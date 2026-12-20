import React, { useEffect, useRef, useState } from 'react';
import { IconPicker } from '../../components/icon-picker/IconPicker.jsx';

/** Note menu presentation only. The caller owns captured metadata and writes. */
export function useNoteIconPicker({ resource, triggerRef, prepareIcon, onIconChange }) {
  const [target, setTarget] = useState(null);
  const [error, setError] = useState();
  const busy = useRef(false);
  const available = Boolean(prepareIcon && onIconChange && resource.revision !== undefined && resource.status !== 'trashed');
  useEffect(() => { if (!available) setTarget(null); }, [available]);

  function openPicker(handoff) {
    if (!available || busy.current) return false;
    setError(undefined);
    const captured = Promise.resolve(prepareIcon(resource.id, resource.revision));
    captured.catch(() => {});
    setTarget({ id: resource.id, icon: resource.icon, captured, handoff });
    return true;
  }
  async function changeIcon(choice) {
    if (!target || busy.current) {
      if (choice?.file) URL.revokeObjectURL(choice.src);
      return;
    }
    const current = target;
    busy.current = true;
    setError(undefined);
    try {
      await onIconChange(current.id, current.captured, choice);
      setTarget(previous => previous === current ? null : previous);
      current.handoff?.onClose();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not update the note icon.');
    } finally {
      busy.current = false;
      if (choice?.file) URL.revokeObjectURL(choice.src);
    }
  }
  const open = Boolean(target) && available;
  return {
    open,
    openPicker: available ? openPicker : undefined,
    picker: <IconPicker anchorRef={triggerRef} returnFocusRef={triggerRef} open={open}
      alignment={target?.handoff?.alignment}
      onClose={() => { target?.handoff?.onClose(); setTarget(null); }}
      onEscape={() => { target?.handoff?.onEscape(); setTarget(null); }} hasIcon={Boolean(target?.icon)} error={error}
      onSelect={emoji => void changeIcon({ type: 'emoji', emoji })}
      onSelectImage={(image, file) => void changeIcon({ type: 'image', src: image.src, file })}
      onRemove={() => void changeIcon(null)} />,
  };
}
