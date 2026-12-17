// The block owns only an immutable attachment reference. Core serves verified
// bytes; this view owns a disposable rendering URL, never another media store.
export function imageBlockView(node, parent, { load, watch }) {
  const document = parent.dom.ownerDocument,
    window = document.defaultView,
    dom = document.createElement('figure'),
    status = document.createElement('span'),
    img = document.createElement('img');
  dom.className = 'image-block';
  dom.contentEditable = 'false';
  img.draggable = false;
  img.hidden = true;
  status.className = 'image-block-status';
  dom.append(img, status);
  let current, url, revision = 0, loading = false, destroyed = false, refresh = false;
  const revoke = () => {
    if (url) window.URL.revokeObjectURL(url);
    url = undefined;
    img.removeAttribute('src');
    img.hidden = true;
  };
  const loadCurrent = async () => {
    if (destroyed || url) return;
    if (loading) { refresh = true; return; }
    loading = true;
    const requested = revision;
    try {
      const { bytes, mime } = await load(current.attrs.attachmentId, current.attrs.hash);
      if (destroyed || requested !== revision) return;
      url = window.URL.createObjectURL(new window.Blob([bytes], { type: mime }));
      img.src = url;
      img.hidden = false;
      status.hidden = true;
    } catch {
      if (!destroyed && requested === revision)
        status.textContent = 'Waiting for image: ' + current.attrs.name;
    } finally {
      loading = false;
      if (refresh) { refresh = false; void loadCurrent(); }
    }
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
      revision++;
      revoke();
      status.hidden = false;
      status.textContent = 'Loading ' + next.attrs.name + '…';
      void loadCurrent();
    }
    return true;
  }
  img.addEventListener('error', () => {
    if (destroyed || !url) return;
    img.hidden = true;
    status.hidden = false;
    status.textContent = 'Preview unavailable: ' + current.attrs.name;
  });
  const unsubscribe = watch?.(loadCurrent);
  update(node);
  return {
    dom,
    update,
    ignoreMutation: () => true,
    destroy() {
      destroyed = true;
      unsubscribe?.();
      revoke();
    },
  };
}
