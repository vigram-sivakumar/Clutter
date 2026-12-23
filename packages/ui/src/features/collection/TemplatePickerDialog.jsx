import React, { useMemo, useRef } from 'react';
import { MoveDestinationPicker } from '../../components/move-destination-picker/MoveDestinationPicker';
import { isTemplateItem, templatePickerItems } from './templatePickerItems.mjs';

/** The From template picker: the shared destination picker listing this Space's templates (folders open, a template is chosen).
 * Choosing one calls `onChoose(templateId)`; making the note is the caller's (`model.createNoteFromTemplate`). With nothing to
 * list it says so, as the folder picker does. */
export function TemplatePickerDialog({ trigger, alignment, folders, pageMetadata, pages, defaultId, purpose = 'create', onChoose, onCreate, onClose, onEscape }) {
  const anchorRef = useRef(trigger), returnFocusRef = anchorRef;
  const items = useMemo(() => templatePickerItems({ folders, pageMetadata, pages, defaultId }), [folders, pageMetadata, pages, defaultId]);
  return (
    <MoveDestinationPicker anchorRef={anchorRef} returnFocusRef={returnFocusRef} open onClose={onClose} onEscape={onEscape ?? onClose} onDismiss={onEscape ?? onClose}
      side="bottom" alignment={alignment ?? 'start'} items={items} label={purpose === 'default' ? 'Default template' : 'From template'} placeholder="Search templates" title="Templates"
      // A folder row only opens (its caret); a template is the choice.
      onSelect={id => { if (id && isTemplateItem(items, id)) onChoose(id); }}
      onCreate={onCreate}
      status={items.length === 0 && <div className="template-picker__status"><span role="status">No templates yet. Type a name to create one.</span></div>} />
  );
}
