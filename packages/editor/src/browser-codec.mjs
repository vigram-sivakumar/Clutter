import * as Y from 'yjs';
import { yXmlFragmentToProseMirrorRootNode } from 'y-prosemirror';
import { noteSchema, taskSchema } from './schema.mjs';
import { fromBase64, parseTaskState, initialInboxTaskState } from '../../core/src/contracts.ts';
import { pageRootPayload } from '../../core/src/root-envelope.ts';
import { pageFields, pageCoverField } from '../../core/src/page-fields.ts';
// CoreClient verifies SHA-256 before a checkout reaches this synchronous codec.
export const browserCodec = {
  read(root) {
    const d = new Y.Doc();
    try {
      Y.applyUpdate(
        d,
        pageRootPayload(
          fromBase64(root.payload),
          root.pageId,
          root.kind === 'note' ? 'notes' : 'tasks'
        )
      );
      return d;
    } catch (e) {
      d.destroy();
      throw e;
    }
  },
  projection(doc, kind) {
    const fields = pageFields(doc, (fragment) =>
      yXmlFragmentToProseMirrorRootNode(
        fragment,
        kind === 'notes' ? noteSchema : taskSchema
      ).toJSON()
    );
    const record = doc.getMap('page');
    const task = kind === 'tasks'
      ? record.has('task') ? parseTaskState(record.get('task')) : initialInboxTaskState()
      : undefined;
    const cover = pageCoverField(record.get('cover'), fields.links);
    return {
      ...fields,
      ...(task === undefined ? {} : { task }),
      ...(cover === undefined ? {} : { cover }),
    };
  },
};
