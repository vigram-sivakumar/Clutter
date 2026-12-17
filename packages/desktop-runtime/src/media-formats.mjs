import { MAX_ASSET_BYTES, isImageMime } from '../../core/src/contracts.ts';
// Image originals retain their bytes and MIME; the existing PDF subset is separate.
import { createHash } from 'node:crypto';
export const MAX_BYTES = MAX_ASSET_BYTES;
export const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
export function validateBytes(bytes, mime) {
  if (!Buffer.isBuffer(bytes) || !bytes.length || bytes.length > MAX_BYTES)
    throw Error('ASSET_BYTE_LIMIT');
  // Original image files are opaque immutable media. The webview owns preview
  // decoding; storage imposes no codec, dimensions, colour or pixel-layout policy.
  if (isImageMime(mime)) return { validation: 'opaque image original' };
  if (mime === 'application/pdf') {
    const text = bytes.toString('latin1'),
      match = /startxref\s+(\d+)\s+%%EOF\s*$/.exec(text);
    if (
      !/^%PDF-1\.[0-7][\r\n]/.test(text) ||
      !match ||
      !text.includes('/Type /Page') ||
      !text.includes('/Root ') ||
      text.slice(Number(match[1]), Number(match[1]) + 4) !== 'xref' ||
      !/trailer\s*<</.test(text) ||
      /\/(JavaScript|JS|OpenAction|AA|Launch|EmbeddedFile|Encrypt)\b/.test(text)
    )
      throw Error('UNSUPPORTED_OR_INVALID_PDF');
    return {
      validation:
        'bounded conventional-xref structural subset; not a general PDF decoder',
    };
  }
  throw Error('UNSUPPORTED_ASSET_MIME');
}
