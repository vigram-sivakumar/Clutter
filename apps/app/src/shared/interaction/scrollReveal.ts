/** Pure reveal policy: no DOM, focus, timing or selection ownership. */
export interface RevealBounds {readonly start:number;readonly end:number}
export function nearestRevealDelta(viewport:RevealBounds,target:RevealBounds):number {
  if(target.start<viewport.start)return target.start-viewport.start;
  if(target.end>viewport.end)return target.end-viewport.end;
  return 0;
}
export function selectedCellRevealDelta(viewport:RevealBounds,target:RevealBounds):number {
  if(target.end-target.start>viewport.end-viewport.start){
    if(target.start>=viewport.end)return target.start-viewport.start;
    if(target.end<=viewport.start)return target.end-viewport.end;
    return 0;
  }
  return nearestRevealDelta(viewport,target);
}
export function centeredRevealDelta(viewport:RevealBounds,target:RevealBounds):number {
  return target.start>=viewport.start && target.end<=viewport.end ? 0 :
    (target.start+target.end-viewport.start-viewport.end)/2;
}
export function usableRevealBounds(viewport:RevealBounds,margin:number,targetSize:number):RevealBounds {
  const height=viewport.end-viewport.start;
  const clearance=Math.max(0,Math.min(margin,(height-Math.min(height,Math.max(1,targetSize)))/2));
  return {start:viewport.start+clearance,end:viewport.end-clearance};
}
export type RevealDirection='forward'|'backward';
export function directionalRevealDelta(viewport:RevealBounds,block:RevealBounds,caret:RevealBounds,direction:RevealDirection):number {
  const fits=block.end-block.start<=viewport.end-viewport.start;
  let delta=0;
  if(fits){
    if(block.start<viewport.start || block.end>viewport.end)
      delta=direction==='forward'?block.end-viewport.end:block.start-viewport.start;
  }else delta=direction==='forward'?block.start-viewport.start:block.end-viewport.end;
  return delta+nearestRevealDelta(viewport,{start:caret.start-delta,end:caret.end-delta});
}
