import { changeTaskBlock } from './task-interactions.mjs';
import { NodeSelection } from 'prosemirror-state';

export function taskBlockView(node, view, getPos, { attach, open, nextId, canEdit }) {
  const document = view.dom.ownerDocument;
  const dom = document.createElement('div');
  dom.className = 'task-block';
  dom.contentEditable = 'false';
  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  checkbox.setAttribute('aria-label', 'Task completion');
  const titleHost = document.createElement('div');
  titleHost.className = 'inline-task-title';
  const titleLink = document.createElement('button');
  titleLink.className = 'task-title-link';
  titleLink.type = 'button';
  const convert = document.createElement('button');
  convert.className = 'task-convert';
  convert.type = 'button';
  convert.textContent = '↗';
  convert.title = 'Convert to task page';
  convert.setAttribute('aria-label', convert.title);
  const retry = document.createElement('button');
  retry.className = 'task-retry';
  retry.type = 'button';
  retry.textContent = 'Retry task';
  dom.append(checkbox, titleHost, titleLink, convert, retry);

  let snapshot, binding, attaching, destroyed = false, wantsFocus = false;
  const visible = () => !destroyed && dom.isConnected && !dom.closest('[inert]');
  function render() {
    const { task, title } = snapshot ?? {};
    checkbox.disabled = !task?.active || !!binding?.busy() || canEdit?.() === false;
    checkbox.checked = !!task?.completed;
    titleHost.hidden = !!task?.pageEnabled;
    titleLink.hidden = !task?.pageEnabled;
    titleLink.textContent = title || 'Task';
    convert.hidden = !task?.active || !!task.pageEnabled;
    convert.disabled = checkbox.disabled;
    retry.hidden = !!attaching || (!!binding && !binding.needsRetry());
    dom.classList.toggle('task-completed', !!task?.completed);
  }
  function focusIfRequested() {
    if (!wantsFocus || !binding || !snapshot?.task?.active) return;
    wantsFocus = false;
    const selected = view.state.selection;
    if (visible() && view.hasFocus() && selected instanceof NodeSelection &&
      selected.node.attrs.blockId === node.attrs.blockId) binding.focus();
  }
  function load() {
    if (attaching || destroyed) return;
    attaching = Promise.resolve().then(() => attach({
      taskId: node.attrs.taskId,
      target: titleHost,
      render(projection) {
        if (projection) snapshot = projection;
        render();
      },
      action(titleView, action) {
        const current = getPos();
        if (!visible() || current === undefined || !binding) return;
        void binding.afterTitleSaved(() => {
          const position = getPos();
          if (!visible() || position === undefined || !titleView.hasFocus()) return;
          const tr = changeTaskBlock(
            view, position, action, titleView.state.doc.firstChild, nextId
          );
          if (!tr) return;
          view.dispatch(tr);
        });
      },
    })).then((session) => {
      if (destroyed) session.destroy();
      else binding = session;
    }).catch(() => {}).finally(() => {
      attaching = null;
      if (!destroyed) {
        render();
        focusIfRequested();
      }
    });
    render();
  }
  checkbox.addEventListener('change', () => {
    const completed = checkbox.checked;
    checkbox.checked = !!snapshot?.task?.completed;
    void binding?.update({ completed });
  });
  titleLink.addEventListener('click', () => {
    if (visible()) void open(node.attrs.taskId, view.dom);
  });
  convert.addEventListener('click', () => {
    void binding?.update({ convert: 'page' }).then((updated) => {
      if (updated && visible()) void open(node.attrs.taskId, view.dom);
    });
  });
  retry.addEventListener('click', () => {
    if (binding) void binding.update();
    else load();
  });
  function update(n) {
    if (n.type !== node.type || n.attrs.taskId !== node.attrs.taskId) return false;
    node = n;
    dom.dataset.blockId = node.attrs.blockId;
    dom.dataset.taskId = node.attrs.taskId;
    dom.dataset.indent = node.attrs.indent;
    dom.style.setProperty('--block-indent', node.attrs.indent);
    return true;
  }
  update(node);
  load();
  return {
    dom,
    update,
    focus() {
      wantsFocus = true;
      focusIfRequested();
    },
    stopEvent: (event) => event.target !== dom,
    ignoreMutation: () => true,
    destroy() {
      destroyed = true;
      binding?.destroy();
    },
  };
}
