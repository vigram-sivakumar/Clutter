import React from 'react';
import { useCalendarDay } from '../../components/calendar/dates/dateClock.mjs';
import { formatOrdinalDay } from '../../components/calendar/dates/dateDisplay.mjs';
import { toDate } from '../../components/calendar/dates/toDate';
import { Card } from '../../components/card/Card.jsx';
import { AppIcon } from '../../components/icon/AppIcon.jsx';
import { menuActions } from '../resource-actions/resourceActions.ts';

/** Pretend handwriting: each line has its own stroke and rhythm, drawn once as [width, path], 14 high. */
const SCRIBBLES = {
  dipping: [106, 'M2 8C6 5 12 1.5 15 2C18 2.5 7 10.5 8.5 11.5C10 12.5 24 3.5 28 3.5C32 3.5 34 10.5 42 10.5C50 10.5 56 7.5 70 7.5C82 7.5 94 8.6 104 8.2'],
  tight: [96, 'M2 9C4.5 5 8 2 10 2.5C12 3 6.5 10.5 8.5 11C10.5 11.5 16.5 2.5 19 3C21 3.5 15.5 10.5 18 11C21 11.5 28 4 33 5.5C39 7.2 46 10 58 8.8C72 7.5 83 8.2 94 7.8'],
  rising: [114, 'M2 10C7 10 13 3.5 18 3.5C23 3.5 19 11 25 11C31 11 38 4.5 46 5C54 5.5 58 9.2 72 8.2C86 7.2 100 5.4 112 5'],
  level: [90, 'M2 7.5C8 3.5 16 3 22 6.5C28 10 35 10.5 43 7C51 3.5 59 5 68 7.5C75 9.2 82 8.2 88 7.8'],
  short: [76, 'M2 6C6 2.5 11 2 14 5.5C17 9 13 11.5 18 11C25 10.4 33 5.5 44 6.5C55 7.5 64 7.8 74 7'],
  wavy: [86, 'M2 9C6 11.5 12 4 18 4.5C24 5 24 10.5 31 10.5C38 10.5 44 5 53 6C62 7 72 9.5 84 8'],
};

/** `of` is the width the scribble sits in, in a 580px card row (115 is the inside of a card). */
function Scribble({ kind, of = 115 }) {
  const [width, path] = SCRIBBLES[kind];
  return (
    <svg className="create-cards__scribble" viewBox={`0 0 ${width} 14`} style={{ width: `${Math.min(100, (width / of) * 100)}%` }} fill="none">
      <path d={path} />
    </svg>
  );
}

function NoteArt() {
  return (
    <>
      <Scribble kind="tight" />
      <Scribble kind="rising" />
      <Scribble kind="dipping" />
    </>
  );
}

function DailyNoteArt({ today }) {
  return (
    <>
      <span className="create-cards__day-badge">{formatOrdinalDay(today)}</span>
      <Scribble kind="dipping" />
      <Scribble kind="rising" />
      <Scribble kind="level" />
    </>
  );
}

function TaskArt() {
  return [['checkboxChecked', 'short'], ['checkboxUnchecked', 'wavy'], ['checkboxUnchecked', 'level']].map(([icon, kind], index) => (
    <span key={index} className="create-cards__task" data-done={icon === 'checkboxChecked' || undefined}>
      <AppIcon icon={icon} />
      <span className="create-cards__task-line"><Scribble kind={kind} of={91} /></span>
    </span>
  ));
}

function TemplateArt() {
  return (
    <>
      <span className="create-cards__slot create-cards__slot--title" />
      <span className="create-cards__slots">
        <span className="create-cards__slot" />
        <span className="create-cards__slot" />
      </span>
    </>
  );
}

/** The cards, in the shared Create menu's order. `title` shortens a catalog label that is too long for a card. */
const cards = [
  { id: 'new-note', description: 'Start writing', Art: NoteArt },
  { id: 'open-todays-daily-note', title: 'Daily note', description: 'Today', Art: DailyNoteArt },
  { id: 'new-task', description: 'Get it done', Art: TaskArt },
  { id: 'new-template', description: 'Reuse a layout', Art: TemplateArt },
];

/**
 * What a new tab can become: one card for each kind of page, each drawn as the thing it makes. Names come from the shared
 * action catalog. `handlers` is keyed by catalog action id; a card with no handler is dimmed and cannot be activated.
 * `unavailable` supplies an explicit reason for an unfinished capability rather than implying it is ready.
 *
 * @param {{ handlers: Partial<Record<import('../resource-actions/resourceActions.ts').CreateActionId, () => void>>, unavailable?: Partial<Record<import('../resource-actions/resourceActions.ts').CreateActionId, string>>, today?: Date }} props
 */
export function CreateCards({ handlers, unavailable = {}, today }) {
  const day = useCalendarDay();
  const current = today ?? toDate(day);
  return (
    <div className="create-cards">
      <ul className="create-cards__list" aria-label="Create">
        {cards.map(({ id, title, description, Art }) => {
          const { label } = menuActions.find(action => action.id === id);
          const reason = unavailable[id];
          const handler = reason ? undefined : handlers[id];
          const cardDescription = reason ?? (typeof description === 'function' ? description(current) : description);
          return (
            <li key={id} className="create-cards__item" data-card={id} data-disabled={!handler || undefined}>
              <Card className="create-cards__card" title={title ?? label} description={cardDescription} aria-label={handler ? label : undefined} aspectRatio="4 / 5" onOpen={handler}>
                <div className="create-cards__art" aria-hidden="true"><Art today={current} /></div>
              </Card>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
