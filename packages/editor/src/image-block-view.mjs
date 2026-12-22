// PM owns the node DOM. Its host resolves a display URL for the reference;
// media authorisation, fetching and caching stay outside the editor.
// Host refreshes (commits and polling) retry a failed image this many times.
const RETRIES = 3;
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
  // failures counts errors for the current reference. Early ones may precede its
  // association commit; one that survives the bounded retries is unavailable.
  let current, url, failed = false, failures = 0, destroyed = false;
  const show = (state) => {
    failed = state === 'failed';
    dom.toggleAttribute('data-loading', state === 'loading');
    img.hidden = state !== 'loaded';
    status.hidden = state === 'loaded';
    status.textContent = (!failed ? 'Loading ' : failures > RETRIES ? 'Preview unavailable: ' : 'Waiting for image: ') +
      current.attrs.name;
  };
  const load = () => {
    if (url) img.src = url;
    else img.removeAttribute('src');
    show(url ? 'loading' : 'failed');
  };
  // An image added in this editor may load before its association commits.
  // Its error response is never cached, so asking again after a commit works.
  const retry = () => {
    if (destroyed || !failed || !url || failures > RETRIES) return;
    img.removeAttribute('src');
    load();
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
    if (changed) {
      url = source(next.attrs.attachmentId, next.attrs.hash);
      failures = 0;
      load();
    }
    return true;
  }
  img.addEventListener('load', () => {
    if (destroyed) return;
    failures = 0;
    show('loaded');
  });
  img.addEventListener('error', () => {
    if (destroyed || !img.getAttribute('src')) return;
    failures++;
    show('failed');
  });
  const unsubscribe = watch?.(retry);
  update(node);
  return {
    dom, update, ignoreMutation: () => true,
    destroy() { destroyed = true; unsubscribe?.(); },
  };
}
