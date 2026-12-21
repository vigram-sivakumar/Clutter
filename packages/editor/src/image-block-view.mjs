// PM owns the node DOM. Its host supplies a scoped presentation subscription;
// media authorisation, URL lifetime and caching stay outside the editor.
export function imageBlockView(node, parent, { source, watch }) {
  const document = parent.dom.ownerDocument,
    dom = document.createElement('figure'),
    status = document.createElement('span'),
    img = document.createElement('img');
  dom.className = 'image-block';
  dom.contentEditable = 'false';
  img.draggable = false;
  img.hidden = true;
  status.className = 'image-block-status';
  dom.append(img, status);
  let current, resource, release, destroyed = false, refresh = false;
  const render = () => {
    if (destroyed) return;
    const state = resource.getSnapshot();
    if (state.status === 'failed' && refresh) {
      refresh = false;
      resource.retry();
      return;
    }
    if (state.status === 'loaded') refresh = false;
    const ready = Boolean(state.src);
    dom.toggleAttribute('data-loading', state.status === 'loading');
    if (ready && img.getAttribute('src') !== state.src) img.src = state.src;
    else if (!ready) img.removeAttribute('src');
    img.hidden = !ready;
    status.hidden = ready;
    status.textContent = (state.status === 'failed' ? 'Waiting for image: ' : 'Loading ') + current.attrs.name;
  };
  const connect = () => {
    release?.();
    resource = source(current.attrs.attachmentId, current.attrs.hash);
    release = resource.subscribe(render);
    render();
  };
  function update(next) {
    if (next.type.name !== 'image_block') return false;
    const changed = !current || next.attrs.attachmentId !== current.attrs.attachmentId ||
      next.attrs.hash !== current.attrs.hash;
    current = next;
    dom.dataset.blockId = next.attrs.blockId;
    dom.dataset.imageId = next.attrs.attachmentId;
    dom.dataset.indent = String(next.attrs.indent);
    dom.style.setProperty('--block-indent', String(next.attrs.indent));
    img.alt = next.attrs.name;
    if (changed) connect();
    return true;
  }
  img.addEventListener('error', () => {
    if (destroyed) return;
    img.hidden = true;
    status.hidden = false;
    status.textContent = 'Preview unavailable: ' + current.attrs.name;
  });
  const unsubscribe = watch?.(() => {
    if (resource?.getSnapshot().status === 'loading') refresh = true;
    else if (resource?.getSnapshot().status === 'failed') resource.retry();
  });
  update(node);
  return {
    dom, update, ignoreMutation: () => true,
    destroy() { destroyed = true; unsubscribe?.(); release?.(); },
  };
}
