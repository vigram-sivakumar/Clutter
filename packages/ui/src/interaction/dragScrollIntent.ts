/** Selection drag admission is separate from velocity and viewport geometry.
 * Starting inside an edge zone or moving across it sideways does not request
 * scroll. Movement toward the edge arms that axis; reversal disarms it
 * immediately. A stationary pointer retains the last admitted direction.
 * Each gesture owns one instance, never shared between sessions. */
export interface DragScrollIntent {
  move(pointer: {x:number;y:number}): void;
  allows(axis: 'x' | 'y', velocity: number): boolean;
}
export function createDragScrollIntent(origin: {x:number;y:number}, threshold = 5): DragScrollIntent {
  let last = {...origin};
  const travel = {x:0,y:0};
  return {
    move(pointer) {
      for (const axis of ['x','y'] as const) {
        const delta = pointer[axis] - last[axis];
        if (delta === 0) continue;
        travel[axis] = Math.sign(delta) === Math.sign(travel[axis]) ? travel[axis] + delta : delta;
      }
      last = {...pointer};
    },
    allows(axis, velocity) {
      return velocity !== 0 && Math.abs(travel[axis]) >= threshold &&
        Math.sign(travel[axis]) === Math.sign(velocity);
    },
  };
}
