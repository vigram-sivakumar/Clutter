import { caretTraceSource } from './caret-trace.mjs';
// Native/window mechanism only; semantic policy stays in the shared UI/Core.
export function bootstrap(config, { caretTrace = false } = {}) {
  const url = new URL(config.url);
  const id = (value) =>
    typeof value === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(value);
  if (
    url.protocol !== 'http:' ||
    url.hostname !== '127.0.0.1' ||
    url.pathname !== '/' ||
    url.search ||
    url.hash ||
    url.username ||
    url.password ||
    !id(config.bootNonce) ||
    !id(config.windowId) ||
    (config.spaceId !== null && !id(config.spaceId)) ||
    typeof config.token !== 'string' ||
    !config.token ||
    (config.initialPageId != null && !id(config.initialPageId)) ||
    (config.initialSpaceId != null && !id(config.initialSpaceId))
  )
    throw Error('INVALID_BOOTSTRAP');
  const publicConfig = {
    url: url.origin,
    token: config.token,
    spaceId: config.spaceId,
    windowId: config.windowId,
    bootNonce: config.bootNonce,
    initialPageId: config.initialPageId ?? null,
    initialSpaceId: config.initialSpaceId ?? null,
    allowDuplicateNoteInTab: config.allowDuplicateNoteInTab ?? false,
    development: config.development === true,
    titlebarOverlay: config.titlebarOverlay === true,
  };
  return `(() => {
 const config=globalThis.__clutterNativeWindowConfig??${JSON.stringify(publicConfig)};
 if(location.origin!==${JSON.stringify(url.origin)}||location.pathname!=='/')return;
 Object.defineProperty(globalThis,'__clutterHost',{value:Object.freeze({url:config.url,token:config.token,spaceId:config.spaceId,windowId:config.windowId,initialPageId:config.initialPageId??null,initialSpaceId:config.initialSpaceId??null,allowDuplicateNoteInTab:config.allowDuplicateNoteInTab??false,titlebarOverlay:config.titlebarOverlay===true})});
 const emit=m=>{location.href='clutter-structured53://event/?m='+encodeURIComponent(JSON.stringify({...m,windowId:config.windowId,bootNonce:config.bootNonce}));};
 const pending=new Map();
 Object.defineProperty(globalThis,'__clutterHostReply',{value:m=>{const p=pending.get(m?.requestId);if(!p)return;clearTimeout(p.timer);pending.delete(m.requestId);m.ok?p.resolve(m.value):p.reject(Error('NATIVE_WINDOW_UNAVAILABLE'));}});
 Object.defineProperty(globalThis,'__clutterOpenWindow',{value:request=>{
   if(!request||!(config.spaceId===null?['pageId','requestId','spaceId']:['pageId','requestId']).every(k=>typeof request[k]==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(request[k])))return Promise.reject(Error('INVALID_WINDOW_REQUEST'));
   if(pending.has(request.requestId))return pending.get(request.requestId).promise;
   let resolve,reject;const promise=new Promise((ok,no)=>{resolve=ok;reject=no;});
   const timer=setTimeout(()=>{pending.delete(request.requestId);reject(Error('WINDOW_OUTCOME_UNKNOWN'));},30000);
   pending.set(request.requestId,{promise,resolve,reject,timer});emit({event:'open-window',pageId:request.pageId,requestId:request.requestId,spaceId:request.spaceId});return promise;
 }});
 Object.defineProperty(globalThis,'__clutterCloseWindow',{value:()=>emit({event:'close-window'})});
 Object.defineProperty(globalThis,'__clutterSetTrafficLights',{value:presentation=>{const {sequence,x,y,fromX,fromY,startedAt,duration,curve}=presentation??{};if(Number.isSafeInteger(sequence)&&sequence>0&&[x,y,fromX,fromY].every(v=>Number.isFinite(v)&&Math.abs(v)<=10000)&&Number.isFinite(startedAt)&&startedAt>0&&startedAt<=8.64e15&&Number.isFinite(duration)&&duration>=0&&duration<=1&&Array.isArray(curve)&&curve.length===4&&curve.every(v=>Number.isFinite(v)&&v>=0&&v<=1))emit({event:'traffic-lights',sequence,x,y,fromX,fromY,startedAt,duration,curve});}});
 Object.defineProperty(globalThis,'__clutterOpenUnsplashLink',{value:url=>{if(typeof url==='string'&&url.length<=4096)emit({event:'open-unsplash-link',url});}});
 Object.defineProperty(globalThis,'__clutterHostEvent',{value:m=>{if(['loading','ready','error'].includes(m?.event))emit({event:m.event});}});
 Object.defineProperty(globalThis,'__clutterClose',{value:async guardNonce=>{let safe=false;try{safe=(await globalThis.clutterWindow?.prepareClose())?.safe===true;}catch{}emit({event:'close',guardNonce,safe});}});
 Object.defineProperty(globalThis,'__clutterResume',{value:()=>globalThis.clutterWindow?.resume()});
 ${config.development === true ? "Object.defineProperty(globalThis,'__clutterDevQuit',{value:()=>emit({event:'dev-quit'})});" : ''}
 ${caretTrace ? caretTraceSource() : ''}
 })();`;
}
