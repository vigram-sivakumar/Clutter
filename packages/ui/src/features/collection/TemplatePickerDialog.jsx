import React, { useMemo, useRef } from 'react';
import { MoveDestinationPicker } from '../../components/move-destination-picker/MoveDestinationPicker';
import { isTemplateItem, templatePickerItems } from './templatePickerItems.mjs';

/** The From template picker: the shared destination picker listing this Space's templates (folders open, a template is chosen).
 * Choosing one calls `onChoose(templateId)`; applying the template in the chosen area is the caller's (`model.createFromTemplate`). With nothing to
 * list it says so, as the folder picker does. */
export function TemplatePickerDialog({ trigger, alignment, offset, returnFocus, folders, pageMetadata, pages, defaultId, purpose = 'create', onChoose, onCreate, onClose, onEscape }) {
  const anchorRef = useRef(trigger), returnFocusRef = useRef(returnFocus ?? trigger);
  const items = useMemo(() => templatePickerItems({ folders, pageMetadata, pages, defaultId }), [folders, pageMetadata, pages, defaultId]);
  return (
    <MoveDestinationPicker anchorRef={anchorRef} returnFocusRef={returnFocusRef} open onClose={onClose} onEscape={onEscape ?? onClose} onDismiss={onEscape ?? onClose}
      side="bottom" alignment={alignment ?? 'start'} offset={offset} items={items} label={purpose === 'default' ? 'Default template' : 'From template'} placeholder="Search templates" title="Templates"
      // A folder row only opens (its caret); a template is the choice.
      onSelect={id => { if (id && isTemplateItem(items, id)) onChoose(id); }}
      onCreate={onCreate}
      status={items.length === 0 && <div className="template-picker__status"><span role="status">No templates yet. Type a name to create one.</span></div>} />
  );
}
