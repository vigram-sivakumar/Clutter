interface DragScrollIntent { allows(axis: 'x' | 'y', velocity: number): boolean; }
import {findVerticalScrollOwner,visibleUsableScrollBounds} from './scrollViewportBounds';
import type {ScrollViewportBounds} from './scrollViewportBounds';
import {createDragFrameLoop,NOMINAL_FRAME_MS} from './dragFrameLoop';
export const findScrollContainer = (from:HTMLElement):HTMLElement|null => findVerticalScrollOwner(from);
export const AUTO_SCROLL_EDGE_ZONE_PX=48;
export const AUTO_SCROLL_MAX_ZONE_PX=24;
/** CSS pixels per second, independent of refresh rate. */
export const AUTO_SCROLL_MIN_SPEED=480;
export const AUTO_SCROLL_MAX_SPEED=1440;
export function autoScrollSpeed(pointer:{readonly x:number;readonly y:number},rect:ScrollViewportBounds):number{
  if(pointer.x<rect.left||pointer.x>rect.right||rect.right<=rect.left)return 0;
  const zone=Math.min(AUTO_SCROLL_EDGE_ZONE_PX,(rect.bottom-rect.top)/4);
  if(zone<=0)return 0;
  const top=rect.top+zone-pointer.y,bottom=pointer.y-(rect.bottom-zone);
  const ramp=zone*(1-AUTO_SCROLL_MAX_ZONE_PX/AUTO_SCROLL_EDGE_ZONE_PX);
  const speed=(depth:number)=>AUTO_SCROLL_MIN_SPEED+(AUTO_SCROLL_MAX_SPEED-AUTO_SCROLL_MIN_SPEED)*Math.min(1,depth/ramp);
  return top>0?-speed(top):bottom>0?speed(bottom):0;
}
/** Limit is an optional content owner (e.g. a table), not another scrollport. */
export function advanceVerticalDragScroll(container:HTMLElement,pointer:{x:number;y:number},bounds:ScrollViewportBounds,
  elapsedMs=NOMINAL_FRAME_MS,limit?:{top:number;bottom:number},intent?:DragScrollIntent):boolean{
  const velocity=autoScrollSpeed(pointer,bounds);
  if(intent && !intent.allows('y',velocity))return false;
  let amount=velocity*elapsedMs/1000;
  if(limit)amount=amount<0?-Math.min(-amount,Math.max(0,bounds.top-limit.top)):
    Math.min(amount,Math.max(0,limit.bottom-bounds.bottom));
  if(!amount)return false;
  const before=container.scrollTop;
  container.scrollTop=before+amount;
  return container.scrollTop!==before;
}
export interface DragAutoScroller{poke():void;stop():void}
export function createDragAutoScroller(containers:HTMLElement|readonly HTMLElement[],
  getPointer:()=>{readonly x:number;readonly y:number},onScrolled:()=>void,intent?:DragScrollIntent):DragAutoScroller{
  const candidates='length' in containers?containers:[containers];
  const doc=candidates[0]?.ownerDocument??document;
  const win=doc.defaultView??window;
  const pick=()=>{
    const pointer=getPointer(),under=doc.elementFromPoint?.(pointer.x,pointer.y)??null;
    const ordered=under?[...candidates.filter(c=>c.contains(under)),...candidates.filter(c=>!c.contains(under))]:candidates;
    for(const container of ordered){
      const bounds=visibleUsableScrollBounds(container);
      if(!bounds)continue;
      const velocity=autoScrollSpeed(pointer,bounds);
      if(velocity!==0 && (!intent || intent.allows('y',velocity)))return {container,pointer,bounds};
    }
    return null;
  };
  const loop=createDragFrameLoop(win,elapsed=>{
    const picked=pick();
    if(!picked||!advanceVerticalDragScroll(picked.container,picked.pointer,picked.bounds,elapsed,undefined,intent))return false;
    onScrolled();return true;
  });
  return {poke(){if(pick())loop.start();},stop(){loop.stop();}};
}
