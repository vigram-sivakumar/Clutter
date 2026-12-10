/** One elapsed-time frame scheduler for every owned drag. A callback can
 * stop/restart without reviving a stale loop. Long pauses cannot cause jumps. */
export const NOMINAL_FRAME_MS = 1000/60;
export interface DragFrameLoop {start():void;stop():void}
export function createDragFrameLoop(win:Window,onFrame:(elapsedMs:number)=>boolean):DragFrameLoop {
  let frame:number|null=null, last:number|null=null, generation=0, running=false;
  function schedule(id:number){
    frame=win.requestAnimationFrame(time=>{
      if(!running||id!==generation)return;
      frame=null;
      const elapsed=last===null?NOMINAL_FRAME_MS:Math.max(0,Math.min(time-last,50));
      last=time;
      const again=onFrame(elapsed);
      if(id!==generation||!running)return;
      if(again) schedule(id); else {running=false;last=null;}
    });
  }
  return {
    start(){if(running)return;running=true;last=null;schedule(++generation);},
    stop(){running=false;generation++;if(frame!==null)win.cancelAnimationFrame(frame);frame=null;last=null;}
  };
}
