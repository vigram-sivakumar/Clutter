// Compile-time API regression checks. Never a runtime composition entry.
import type { Command, PageContent, TaskState, DateValue } from './contracts.ts';
const read: Command = {
  apiVersion: 1,
  spaceId: 's',
  method: 'page.read',
  pageId: 'p',
};
// @ts-expect-error version is a literal contract, not any number
const wrongVersion: Command = { ...read, apiVersion: 2 };
// @ts-expect-error the catalogue requires a guarded update
const missingHead: Command = {
  apiVersion: 1,
  spaceId: 's',
  method: 'page.update',
  pageId: 'p',
  operationId: 'o',
  patch: { properties: {} },
};
const mismatch: PageContent['properties'] = {
  // @ts-expect-error typed property values cannot disagree with their type
  due: { type: 'number', value: 'tomorrow' },
};
void [read, wrongVersion, missingHead, mismatch];
const inbox: TaskState = { noteId: null, blockId: null, active: true, completed: false, pageEnabled: true };
// @ts-expect-error Inbox is always page-ready and has no half note placement
const invalidInbox: TaskState = { ...inbox, blockId: 'slot' };
// @ts-expect-error Inbox cannot have inline presentation
const inlineInbox: TaskState = { ...inbox, pageEnabled: false };
void [inbox, invalidInbox, inlineInbox];

const dateDue: DateValue = { type: 'date', date: '2026-12-27' };
const timeDue: DateValue = { type: 'time', at: '2026-12-27T03:30:00.000Z', timeZone: 'Asia/Kolkata' };
// @ts-expect-error a timed deadline retains its original zone
const missingZone: DateValue = { type: 'time', at: '2026-12-27T03:30:00.000Z' };
// @ts-expect-error a date-only value has no time zone
const mixedDue: DateValue = { type: 'date', date: '2026-12-27', timeZone: 'UTC' };
void [dateDue, timeDue, missingZone, mixedDue];
