import { formatDateReferenceDisplay, isValidDateReference, serializeDateReference } from '@shared/helpers/time/dateReference';
import { fallbackWikiLinkResolution, type ResolveWikiLink } from '../editor/codemirror/wikilink/wikiLinkResolution';
import { fallbackTagResolution, type ResolveTag } from '../editor/codemirror/tag/tagResolution';
import type { ResolvePageEmbed } from './blocks/pageEmbedResolution';

/** Existing semantic resolution contracts; no layout or activation policy. */
export interface InlineLabelResolvers {
  readonly resolveWikiLink?: ResolveWikiLink;
  readonly resolveTag?: ResolveTag;
  readonly resolveEmbed?: ResolvePageEmbed;
}

export function readWikiLinkLabel(path: string, alias: string | null, resolve?: ResolveWikiLink) {
  return resolve ? resolve(path, alias) : fallbackWikiLinkResolution(path);
}

export function readTagLabel(name: string, resolve?: ResolveTag) {
  return resolve ? resolve(name) : fallbackTagResolution(name);
}

export function readDateLabel(isoDate: string, time?: string) {
  const reference = time === undefined ? { isoDate } : { isoDate, time };
  const valid = isValidDateReference(reference);
  return { valid, label: valid ? formatDateReferenceDisplay(reference) : serializeDateReference(reference) };
}

export function readEmbedLabel(path: string, resolve?: ResolvePageEmbed): string {
  if (!resolve) return path;
  const result = resolve(path);
  return result.status === 'resolved' ? result.title : result.displayLabel;
}
