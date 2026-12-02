import { useLayoutEffect, useRef, useState } from 'react';
import type { SourcedTask } from '@core/application/page/EffectivePageState';
import { createDragAutoScroller, usePointerDrag, type PointerDragSession } from '@shared/interaction';
import { toISODate } from '@shared/helpers/time/helpers/toISODate';
import type { DropFeedbackShape } from '@components/drag-ghost/DropFeedback';
import { classifyDueDate } from '../helpers/taskDueDate';
import type { TaskActions } from '../helpers/createTaskActions';

type TodayRect = Extract<DropFeedbackShape, { kind: 'inside' }>['rect'];

/** Only the visible part of this Tasks panel's Today section is a destination. */
function todayTarget(session: PointerDragSession): TodayRect | null {
  const content = session.source.closest<HTMLElement>('.view--content');
  const section = content?.querySelector('[data-section="today"]')?.closest<HTMLElement>('.section');
  if (!session.source.isConnected || !content || !section) return null;

  const bounds = section.getBoundingClientRect();
  const viewport = content.getBoundingClientRect();
  const left = Math.max(bounds.left, viewport.left);
  const right = Math.min(bounds.right, viewport.right);
  const top = Math.max(bounds.top, viewport.top);
  const bottom = Math.min(bounds.bottom, viewport.bottom);
  const { x, y } = session.pointer;
  if (right <= left || bottom <= top || x < left || x >= right || y < top || y >= bottom) return null;

  // Ghost and feedback are pointer-transparent. An obscuring overlay is
  // not the Today section even if its geometry lies over that section.
  const hit = document.elementFromPoint?.(x, y);
  if (hit && !section.contains(hit)) return null;
  return { left, top, width: right - left, height: bottom - top };
}

/** Task destination policy only: the shared drag system owns gesture and visuals. */
export function useTaskDragToToday(changeDueDate: TaskActions['changeDueDate']) {
  const shownSession = useRef<PointerDragSession | null>(null);
  const [feedback, setFeedback] = useState<TodayRect | null>(null);

  const { drag, press } = usePointerDrag<SourcedTask>({
    onRelease(task) {
      const session = shownSession.current;
      shownSession.current = null;
      if (!session || !todayTarget(session) || task.completed || classifyDueDate(task.dueDate) === 'today') return;

      const today = toISODate(new Date());
      // The existing date mutation accepts a timed token. Change the day,
      // not the recorded time; keep the original sourced occurrence.
      changeDueDate(task, task.dueTime ? `${today}T${task.dueTime}` : today);
    },
    onCancel() {
      shownSession.current = null;
    },
  });

  useLayoutEffect(() => {
    if (!drag) {
      setFeedback(null);
      return;
    }
    const { session } = drag;
    const content = session.source.closest<HTMLElement>('.view--content');
    if (!content) return;

    const update = () => {
      const next = todayTarget(session);
      shownSession.current = next ? session : null;
      setFeedback(previous =>
        previous && next &&
        previous.left === next.left && previous.top === next.top &&
        previous.width === next.width && previous.height === next.height
          ? previous : next
      );
    };
    const scroller = createDragAutoScroller(content, () => session.pointer, update);
    const onMove = () => {
      update();
      scroller.poke();
    };
    onMove();
    const unsubscribe = session.subscribe(onMove);
    document.addEventListener('scroll', onMove, true);
    window.addEventListener('resize', onMove);

    return () => {
      shownSession.current = null;
      unsubscribe();
      document.removeEventListener('scroll', onMove, true);
      window.removeEventListener('resize', onMove);
      scroller.stop();
    };
  }, [drag]);

  return { drag, press, feedback };
}
