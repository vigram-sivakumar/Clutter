import type { Buffer } from 'node:buffer';
export const MAX_BYTES: number;
export function hash(bytes: string | Uint8Array): string;
export function validateBytes(bytes: Buffer, mime: string): unknown;
