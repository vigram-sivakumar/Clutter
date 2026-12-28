import { addMonthsClamped } from '../../../components/calendar/dates/calendarMath.ts';
import { addDays } from '../../../components/calendar/dates/math.ts';
import { toISODate } from '../../../components/calendar/dates/toISODate.ts';
import { taskNoteGroups } from '../tasks/taskNoteGroups.mjs';

const note = (id, title, emoji) => ({ id, title, emoji });
const kickoff = note('sample-kickoff', 'Project kickoff', '🍊');
const reading = note('sample-reading', 'Reading list', '🍜');
const researchPlan = note('sample-research', 'Research plan');

export const sampleFavorites = [kickoff, reading];

export const sampleTags = [
  {
    id: 'tag-design',
    title: 'design',
    pinned: true,
    emoji: '🥦',
    children: [
      kickoff,
      {
        id: 'tag-design-layout-context',
        kind: 'context',
        noteId: kickoff.id,
        title: 'Review the sidebar layout with the team',
      },
      {
        id: 'tag-design-states-context',
        kind: 'context',
        noteId: kickoff.id,
        title: 'Check the empty and loading states',
      },
    ],
  },
  { id: 'tag-roadmap', title: 'roadmap', pinned: true, children: [] },
  { id: 'tag-reading', title: 'reading', children: [reading] },
  {
    id: 'tag-research',
    title: 'research',
    children: [
      researchPlan,
      {
        id: 'tag-research-interviews',
        kind: 'context',
        noteId: 'sample-questions',
        title: 'Collect feedback from the pilot interviews',
      },
    ],
  },
  { id: 'tag-someday', title: 'someday', children: [] },
];

export const sampleFolders = [
  {
    id: 'sample-projects',
    title: 'Projects',
    children: [
      {
        id: 'sample-design',
        title: 'Design explorations',
        children: [
          note('sample-layout', 'Workspace layout sketches'),
          note('sample-icons', 'Icon and spacing notes'),
        ],
      },
      kickoff,
      note('sample-brief', 'Project brief'),
      note('sample-agenda', 'Workshop agenda'),
      researchPlan,
      note('sample-questions', 'Interview questions'),
      note('sample-synthesis', 'Interview synthesis'),
      note('sample-prototype', 'Prototype checklist'),
      note('sample-handoff', 'Design handoff'),
      note('sample-feedback', 'Feedback log'),
      note('sample-followups', 'Follow-up questions'),
      note('sample-retro', 'Project retrospective'),
    ],
  },
  {
    id: 'sample-reference',
    title: 'Reference',
    children: [reading, note('sample-glossary', 'Team glossary')],
  },
  { id: 'sample-ideas', title: 'Ideas', children: [] },
];

function findSampleNote(items, noteId) {
  for (const item of items) {
    if (!item.children && item.id === noteId) return item;
    if (item.children) {
      const note = findSampleNote(item.children, noteId);
      if (note) return note;
    }
  }
  return undefined;
}

export function toggleSampleFavorite(favorites, noteId) {
  if (favorites.some(({ id }) => id === noteId)) {
    return favorites.filter(({ id }) => id !== noteId);
  }
  const note = findSampleNote(sampleFolders, noteId);
  return note ? [...favorites, note] : favorites;
}

export function createSampleDailyNotes(today = toISODate(new Date())) {
  const month = `${today.slice(0, 7)}-01`;
  const sample = (offset, day, title) => ({
    date: `${addMonthsClamped(month, offset).slice(0, 7)}-${String(day).padStart(2, '0')}`,
    title,
  });
  const entries = [
    sample(-2, 10, 'Workshop takeaways'),
    sample(-2, 22, 'Research highlights'),
    sample(-1, 4, 'Review the first prototype'),
    sample(-1, 13, 'Team planning'),
    sample(-1, 23, 'Close out open questions'),
    sample(0, 1, 'Plan for the month'),
    sample(0, 3, 'Meeting notes'),
    sample(0, 6, 'Research questions'),
    sample(0, 9, 'Sketch the sidebar'),
    sample(0, 12, 'Review keyboard navigation'),
    sample(0, 15, 'Prototype feedback'),
    sample(0, 18, 'Follow up with the team'),
    sample(0, 21, 'Review open decisions'),
    sample(0, 24, 'Draft the next plan'),
    sample(0, 27, 'Month in review'),
    sample(1, 2, 'Plan next month'),
    sample(1, 11, 'Prototype review'),
    sample(1, 23, 'Gather feedback'),
    sample(2, 6, 'Research follow-up'),
    sample(2, 19, 'Share the next build'),
  ];
  return [
    ...entries.filter((entry) => entry.date !== today),
    { date: today, title: '' },
  ];
}

/** Preview records only: explicit Core-shaped query facts, never live task classification. */
export function createSampleTaskSidebar(today) {
  const row = (pageId, title, due, overdue = false) => ({ pageId, title, kind: 'task', head: 'preview', sequence: 1,
    task: { active: true, completed: false, pageEnabled: true, noteId: 'sample-note', blockId: pageId, ...(due ? { due } : {}) },
    dueToday: due?.date === today, overdue });
  const review = row('sample-review', 'Review navigation', { type: 'date', date: today });
  const proposal = row('sample-proposal', 'Send proposal', { type: 'date', date: addDays(today, -1) }, true);
  proposal.task = { ...proposal.task, noteId: null, blockId: null };
  const completed = [row('sample-done-1', 'Define scope'), row('sample-done-2', 'Gather feedback')]
    .map(task => ({ ...task, task: { ...task.task, completed: true } }));
  const noteTasks = [review, row('sample-empty', 'Update empty states'), row('sample-spacing', 'Check spacing', { type: 'date', date: addDays(today, 1) }), ...completed];
  return { notes: { status: 'ready', rows: taskNoteGroups(noteTasks,
      [{ pageId: 'sample-note', title: 'Product review' }], [{ pageId: 'sample-note', icon: { type: 'emoji', emoji: '🍊' } }]) },
    focusTasks: { status: 'ready', rows: [proposal, review] } };
}
