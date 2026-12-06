import { useContext } from 'react';
import { SnapshotConsumerContext } from '../../../snapshots/SnapshotConsumerContext';
import { SnapshotNoteBody } from './SnapshotNoteBody';
import { NotePageCanvas } from './NotePageCanvas';
import type { NotePreviewPresentation } from './notePreviewPresentation';
import type { NotePreviewResolvers } from '../notePreviewResolvers';

interface Props extends NotePreviewPresentation {
  pageId: string;
  markdown?: string;
  resolvers?: NotePreviewResolvers;
}

/** Runtime selection belongs here, not in the raster renderer. Undefined
 * denotes the non-native browser harness; null denotes native loading.
 * No native capture failure can select the DOM painter. */
export function NotePreviewBody({ pageId, markdown, resolvers, inset = '0px', ...presentation }: Props) {
  const service = useContext(SnapshotConsumerContext);
  return service === undefined
    ? <NotePageCanvas markdown={markdown} resolvers={resolvers} inset={inset} {...presentation} />
    : <SnapshotNoteBody pageId={pageId} markdown={markdown} inset={inset} {...presentation} />;
}
