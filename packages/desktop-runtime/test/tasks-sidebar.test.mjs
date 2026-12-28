import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { build } from 'esbuild';
import { JSDOM, VirtualConsole } from 'jsdom';
import { CoreClient, SpaceService } from '@clutter/core';
import { qualifiedEngine } from '@clutter/editor/backend';
import { pageContent } from '../../editor/src/schema.mjs';
import { SqliteProfile } from '../src/sqlite-store.ts';
import { WindowWorkspace } from '../../ui/src/window-workspace.mjs';
import { readSidebarTasks } from '../../ui/src/features/sidebar/tasks/useSidebarTasks.mjs';
import { taskNoteGroups } from '../../ui/src/features/sidebar/tasks/taskNoteGroups.mjs';
const ok = reply => { assert.equal(reply.ok, true, JSON.stringify(reply)); return reply.value; };

test('sidebar read paging holds Core context and stops superseded or failed reads without an empty success', async () => {
  const requests = [], first = { now: '2027-01-01T00:00:00.000Z', timeZone: 'Asia/Kolkata' };
  const client = { execute: async command => {
    requests.push(command);
    return { ok: true, value: { tasks: [{ pageId: requests.length === 1 ? 'a' : 'b' }],
      context: first, ...(requests.length === 1 ? { next: 'a' } : {}) } };
  } };
  const rows = await readSidebarTasks(client, 's', { type: 'note', noteId: 'n' }, {});
  assert.deepEqual(rows.map(row => row.pageId), ['a', 'b']);
  assert.equal(requests[1].afterId, 'a'); assert.equal(requests[1].now, first.now); assert.equal(requests[1].timeZone, first.timeZone);
  assert.equal(requests[0].completed, false); assert.equal(requests[0].limit, 100);
  requests.length = 0;
  await readSidebarTasks(client, 's', { type: 'all' }, {}, () => true, { includeCompleted: true });
  assert.equal(requests.length, 2);
  assert.ok(requests.every(command => !Object.hasOwn(command, 'completed')), 'Notes requests both completion states on every page');
  assert.equal(requests[1].now, first.now); assert.equal(requests[1].timeZone, first.timeZone);
  const cancelled = await readSidebarTasks(client, 's', { type: 'focus' }, first, () => false);
  assert.equal(cancelled, undefined);
  await assert.rejects(readSidebarTasks({ execute: async () => ({ ok: false }) }, 's', { type: 'focus' }, first), /Could not load tasks/);
});

test('note progress counts all accepted tasks, excludes Inbox and completed-only notes, and keeps shared sort/date labels', () => {
  const task = (noteId, completed) => ({ task: { noteId, completed } });
  const pages = [{ pageId: 'b', title: 'Banana' }, { pageId: 'a', title: 'Apple' }, { pageId: 'c', title: 'Cherry' }];
  const metadata = [{ pageId: 'daily', role: 'daily-note', day: '2026-12-28' }];
  const groups = taskNoteGroups([task('b', false), task('b', true), task('b', true), task('a', false),
    task('c', true), task(null, false), task('daily', false)], pages, metadata, new Date(2026, 11, 28, 12));
  assert.deepEqual(groups.map(note => note.id), ['a', 'b', 'daily']);
  assert.deepEqual(groups.map(({ completed, total }) => [completed, total]), [[0, 1], [2, 3], [0, 1]]);
  assert.match(groups[2].title, /^Today, 28 December/);
  assert.ok(groups.every(note => !Object.hasOwn(note, 'tasks')), 'count projections keep no task-body or child-row copy');
});

function fixture(t) {
  const directory = mkdtempSync(join(tmpdir(), 'clutter-sidebar-'));
  const profile = SqliteProfile.create(join(directory, 'profile')), spaceId = profile.createSpace('Sidebar').spaceId;
  const service = new SpaceService(profile.space(spaceId), qualifiedEngine, { now: () => '2027-03-15T00:00:00.000Z', timeZone: () => 'Asia/Kolkata', newGrant: () => crypto.randomUUID() });
  let lose = false, updates = [], failList = false;
  const client = new CoreClient(async command => {
    if (command.method === 'page.list' && failList) return { ok: false, error: { code: 'READ_FAILED' } };
    const reply = await service.execute(command, { spaceId, scopes: ['read', 'write'], peerId: 'sidebar' });
    if (command.method === 'task.update') {
      updates.push(command);
      if (lose) { lose = false; return { ok: false, error: { code: 'OUTCOME_UNKNOWN' } }; }
    }
    return reply;
  }, callback => service.subscribe(callback));
  let serial = 0;
  const workspace = new WindowWorkspace({ client, spaceId, windowId: 'sidebar', nextId: () => 'sidebar-' + ++serial });
  const run = async input => ok(await client.execute({ apiVersion: 1, spaceId, ...input }));
  const row = async () => (await run({ method: 'task.list' })).tasks[0];
  const read = () => run({ method: 'page.read', pageId: 'task' });
  t.after(async () => { for (const editor of workspace.editors.values()) { await editor.prepareClose(); await editor.releaseAfterClose(); } profile.close(); rmSync(directory, { recursive: true, force: true }); });
  return { workspace, run, read, row, updates, lose() { lose = true; }, failList() { failList = true; } };
}

test('sidebar duplicate completion uses Core and preserves the same recurring task body', async t => {
  const x = fixture(t);
  await x.run({ method: 'page.create', kind: 'task', pageId: 'task', operationId: 'create',
    due: { type: 'date', date: '2027-03-12' }, repeat: { frequency: 'monthly', interval: 1 },
    content: pageContent('Review', 'Body remains'), properties: {} });
  const row = await x.row();
  const a = x.workspace.changeSidebarTask(row, { completed: true }), b = x.workspace.changeSidebarTask(row, { completed: true });
  assert.equal(a, b); await a;
  const saved = await x.read(); assert.equal(saved.task.completed, false); assert.equal(saved.task.due.date, '2027-04-12');
  assert.equal(saved.content.value.content[1].content[0].text, 'Body remains'); assert.equal(x.updates.length, 1);
  assert.equal(x.workspace.editor('task').taskCommands.size, 0);
});

test('sidebar uncertain completion keeps its original receipt request for close retry and never advances twice', async t => {
  const x = fixture(t);
  await x.run({ method: 'page.create', kind: 'task', pageId: 'task', operationId: 'create',
    due: { type: 'date', date: '2027-03-12' }, repeat: { frequency: 'monthly', interval: 1 } });
  x.lose();
  await assert.rejects(x.workspace.changeSidebarTask(await x.row(), { completed: true }), /Could not confirm/);
  assert.equal(x.workspace.editor('task').taskCommands.size, 1);
  assert.equal((await x.workspace.prepareClose()).safe, true);
  assert.equal(x.updates.length, 2); assert.deepEqual(x.updates[0], x.updates[1]);
  assert.equal((await x.read()).task.due.date, '2027-04-12');
});

test('a failed presentation refresh after accepted completion cannot turn it into another repeat', async t => {
  const x = fixture(t);
  await x.run({ method: 'page.create', kind: 'task', pageId: 'task', operationId: 'create',
    due: { type: 'date', date: '2027-03-12' }, repeat: { frequency: 'monthly', interval: 1 } });
  const row = await x.row(); x.failList();
  assert.equal(await x.workspace.changeSidebarTask(row, { completed: true }), true);
  assert.equal(x.updates.length, 1); assert.equal((await x.read()).task.due.date, '2027-04-12');
});


test('live sidebar groups open tasks across the Space, distinguishes failure and retains notes across navigation', async () => {
  const output = await build({ stdin: { resolveDir: resolve('packages/ui/src'), loader: 'jsx', contents: `
    import React from 'react';
    import {createRoot} from 'react-dom/client';
    import {LiveTasksSidebarView} from './features/sidebar/tasks/TasksSidebarView.jsx';
    import './App.css';
    const rows = Array.from({length:13}, (_, i) => ({pageId:'b-task-' + i,title:'Task ' + i,kind:'task',head:'h',sequence:1,
      task:{active:true,completed:false,pageEnabled:true,noteId:'b',blockId:'slot-'+i},dueToday:true,overdue:false}));
    const done = [0,1].map(i => ({...rows[0],pageId:'done-'+i,task:{...rows[0].task,completed:true}}));
    const completedOnly = {...done[0],pageId:'c-task',task:{...done[0].task,noteId:'c'}};
    window.failNotes = true; window.focusRows = []; window.requests = []; window.openedNotes = [];
    window.openedTasks = []; window.completedTasks = [];
    window.readResolvers = []; window.holdReads = false; window.draftTitle = null;
    const listeners = new Set(); let version = 0;
    const inbox = {...rows[0], pageId:'inbox-task', title:'Inbox task', task:{...rows[0].task,noteId:null,blockId:null}};
    const client = { subscribe(callback) { window.hint = callback; return () => {}; }, async execute(c) {
      window.requests.push(c);
      if(window.holdReads) await new Promise(resolve => window.readResolvers.push(resolve));
      if(c.filter.type === 'all' && window.failNotes) return {ok:false,error:{code:'READ_FAILED'}};
      return {ok:true,value:{tasks:c.filter.type === 'focus' ? window.focusRows : [...rows,...done,inbox,completedOnly],context:{now:c.now,timeZone:c.timeZone}}};
    }};
    const pages = [{pageId:'a',kind:'note',title:'Apple'},{pageId:'b',kind:'note',title:'Banana'}, {pageId:'c',kind:'note',title:'Cherry'}, {pageId:'b-task-0',kind:'task',title:'Task 0'}, {pageId:'inbox',kind:'task',title:'Inbox task'}];
    const metadata = [{pageId:'a',status:'active'}, {pageId:'b',status:'active',icon:{type:'emoji',emoji:'🍌'}}];
    const workspace = {client,spaceId:'s',pages,subscribe:callback=>{listeners.add(callback);return()=>listeners.delete(callback);},snapshot:()=>version,canNavigate:true,open:async id=>window.openedNotes.push(id),
      openSidebarTask:async task=>window.openedTasks.push(task.pageId),
      changeSidebarTask:async task=>window.completedTasks.push(task.pageId),
      presentPageSummary:task=>window.draftTitle && task.pageId==='b-task-0' ? {...task,title:window.draftTitle} : task};
    const root = createRoot(document.querySelector('#root'));
    function Host({id}) { const [local, setLocal] = React.useState({collapsed:{},showAll:{}}); return <LiveTasksSidebarView workspace={workspace} pages={pages} pageMetadata={metadata} selectedPageId={id}
      state={local} setState={setLocal} onOpenView={()=>{}} />; }
    window.render = id => root.render(<Host id={id}/>);
    window.dispose = () => root.unmount();
    window.enableFocus = () => { window.focusRows = [rows[0]]; window.hint({pageIds:['b-task-0'],sequence:2}); };
    window.enableAllFocus = () => { window.focusRows = rows.filter(row=>!row.task.completed); window.hint({pageIds:['b-task-0'],sequence:2}); };
    window.completeOne = () => { const index=rows.length-1; rows[index]={...rows[index],task:{...rows[index].task,completed:true}}; window.hint({pageIds:[rows[index].pageId],sequence:2}); };
    window.clearNotes = () => { rows.length = 0; window.focusRows = []; window.hint({pageIds:['b-task-0'],sequence:3}); };
    window.typeTitle = title => { window.draftTitle = title; version++; for(const callback of listeners) callback(); };
    window.render('a');
  ` }, bundle: true, write: false, outdir: '/sidebar-test', format: 'iife', platform: 'browser' });
  const errors = [], console = new VirtualConsole(); console.on('jsdomError', error => errors.push(error.message));
  const dom = new JSDOM('<div id="root"></div>', { runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: console });
  dom.window.matchMedia = () => ({matches:false,addEventListener(){},removeEventListener(){}});
  const doc = dom.window.document;
  const wait = async check => { for(let i=0;i<180;i++){if(check())return;await new Promise(resolve=>setTimeout(resolve,10));}assert.ok(check(),JSON.stringify({text:doc.body.textContent,errors})); };
  try {
    dom.window.eval(output.outputFiles.find(file => file.path.endsWith('.js')).text);
    await wait(() => doc.querySelector('[data-task-section="notes"] [role="alert"]'));
    assert.match(doc.body.textContent, /Could not load tasks/);
    dom.window.failNotes = false;
    doc.querySelector('[data-task-section="notes"] .entry-interactive').click();
    await wait(() => doc.querySelector('[data-note-id="b"]'));
    assert.equal(doc.querySelector('[data-note-id="a"]'), null, 'a note with no open tasks is absent');
    assert.equal(doc.querySelector('[data-note-id="inbox"]'), null, 'Inbox tasks do not become a note group');
    assert.equal(doc.querySelector('[data-note-id="c"]'), null, 'completed-only notes remain outside the section');
    const noteRow = doc.querySelector('[data-note-id="b"]');
    const progress = () => noteRow.querySelector('.entry__meta [role="progressbar"]');
    assert.equal(progress().textContent, '2/15', 'completed tasks are counted in the same accepted read as open tasks');
    assert.equal(noteRow.querySelector('.tree-entry-leading__caret'), null);
    doc.querySelector('[data-note-id="b"]').click();
    await wait(() => dom.window.openedNotes[0] === 'b');
    assert.equal(doc.querySelector('[data-note-tasks]'), null, 'the note is a navigation entry with no expandable task children');
    noteRow.focus(); noteRow.dispatchEvent(new dom.window.KeyboardEvent('keydown', {key:'ArrowRight',bubbles:true}));
    assert.equal(doc.querySelector('[data-note-tasks]'), null, 'hierarchy keys cannot restore retired children');
    dom.window.completeOne();
    await wait(() => progress().textContent === '3/15');
    dom.window.enableAllFocus();
    await wait(() => doc.querySelectorAll('[data-task-section="focus"] .sidebar-task-entry').length === 10);
    assert.match(doc.querySelector('[data-task-section="focus"]').textContent, /2 more/);
    doc.querySelector('[data-task-section="focus"] .show-more-entry').click();
    await wait(() => doc.querySelectorAll('[data-task-section="focus"] .sidebar-task-entry').length === 12);
    const taskEntry = doc.querySelector('[data-task-section="focus"] [data-task-id="b-task-0"]');
    assert.ok(taskEntry.classList.contains('entry'), 'the task surface is Entry itself');
    const complete = taskEntry.querySelector('.entry__leading > .checkbox');
    assert.ok(complete, 'the checkbox belongs to the Entry leading slot');
    assert.equal(complete.hasAttribute('data-roving-navigation-item'), false, 'the checkbox shares the row navigation identity');
    assert.equal(taskEntry.style.getPropertyValue('--tree-level'), '0');
    complete.click();
    await wait(() => dom.window.completedTasks.length === 1);
    assert.equal(dom.window.completedTasks[0], 'b-task-0');
    assert.equal(dom.window.openedTasks.length, 0, 'nested completion never opens the task page');
    taskEntry.click();
    await wait(() => dom.window.openedTasks[0] === 'b-task-0');
    dom.window.enableFocus();
    await wait(() => doc.querySelectorAll('[data-task-section="focus"] .sidebar-task-entry').length === 1);
    assert.equal(doc.querySelectorAll('[data-roving-navigation-item="note:b:b-task-0"]').length, 0);
    assert.equal(doc.querySelectorAll('[data-roving-navigation-item="focus:b-task-0"]').length, 1);
    dom.window.holdReads = true;
    dom.window.focusRows = [];
    dom.window.hint({pageIds:['b-task-0'],sequence:3});
    await wait(() => dom.window.readResolvers.length === 2);
    assert.equal(doc.querySelectorAll('[data-task-section="focus"] .sidebar-task-entry').length, 1, 'accepted rows stay during refresh');
    dom.window.holdReads = false;
    for(const resolve of dom.window.readResolvers.splice(0)) resolve();
    await wait(() => doc.querySelector('[data-task-section="focus"]').textContent.includes('You’re all clear for today'));
    const flashes = [];
    const observer = new dom.window.MutationObserver(() => flashes.push(doc.querySelector('[data-task-section="focus"]').textContent));
    observer.observe(doc.querySelector('[data-task-section="focus"]'), {subtree:true,childList:true,characterData:true});
    dom.window.holdReads = true;
    dom.window.hint({pageIds:['b-task-0'],sequence:4});
    await wait(() => dom.window.readResolvers.length === 2);
    dom.window.typeTitle('Typing continues');
    assert.equal(progress().textContent, '3/15', 'accepted counts remain while replacement reads are pending');
    assert.equal(doc.querySelector('[data-task-section="focus"]').textContent.includes('Loading tasks'), false);
    dom.window.holdReads = false;
    for(const resolve of dom.window.readResolvers.splice(0)) resolve();
    await new Promise(resolve => setTimeout(resolve, 20));
    observer.disconnect();
    assert.ok(flashes.every(text => !text.includes('Loading tasks')), 'an accepted empty Focus does not flash loading');
    assert.equal(progress().textContent, '3/15');
    dom.window.enableFocus();
    await wait(() => doc.querySelector('[data-task-section="focus"]').textContent.includes('Typing continues'));
    for(const pageId of ['b-task-0','inbox',null]) {
      dom.window.render(pageId);
      await new Promise(resolve => setTimeout(resolve, 20));
      assert.ok(doc.querySelector('[data-note-id="b"]'), 'note groups persist across active page changes');
    }
    assert.match(doc.querySelector('[data-note-id="b"]').textContent, /🍌/);
    assert.ok(dom.window.requests.filter(request=>request.filter.type==='focus').every(request => request.completed === false));
    assert.ok(dom.window.requests.filter(request=>request.filter.type==='all').every(request => !Object.hasOwn(request, 'completed')));
    dom.window.clearNotes();
    await wait(() => !doc.querySelector('[data-note-id="b"]'));
    assert.match(doc.querySelector('[data-task-section="notes"]').textContent, /No notes with open tasks/);
    assert.deepEqual(errors, []);
  } finally { dom.window.dispose?.(); dom.window.close(); }
});

test('sidebar conversion keeps identity and honours a newer navigation intent', async t => {
  const x = fixture(t), content = pageContent('Inline note', '');
  content.value.content.push({type:'task_block',attrs:{taskId:'task',blockId:'slot',indent:0,parentId:null}});
  await x.run({method:'page.create',kind:'note',pageId:'note',operationId:'note',content,properties:{}});
  const row = await x.row(); assert.equal(row.task.pageEnabled, false);
  const opened = [];
  t.mock.method(x.workspace,'open',async id=>opened.push(id));
  const original = x.workspace.changeSidebarTask.bind(x.workspace);
  t.mock.method(x.workspace,'changeSidebarTask',async (...args)=> { const saved = await original(...args); x.workspace.focusEpoch++; return saved; });
  assert.equal(await x.workspace.openSidebarTask(row), false);
  assert.deepEqual(opened, []); assert.equal((await x.read()).task.pageEnabled, true);
  assert.equal((await x.read()).task.noteId, 'note');
});
