// Deterministic, offline sample images for stories (data URIs, so no network and stable pixels).
const svg = (body, width, height) =>
  'data:image/svg+xml,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${body}</svg>`
  );

export const sampleSquare = svg(
  '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#60aaf6"/><stop offset="1" stop-color="#cf3544"/></linearGradient></defs><rect width="64" height="64" fill="url(#g)"/>',
  64, 64
);
export const sampleWide = svg(
  '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#8bc1fa"/><stop offset="1" stop-color="#ffb347"/></linearGradient></defs><rect width="400" height="160" fill="url(#g)"/>',
  400, 160
);
export const brokenImage = 'data:image/png;base64,AAAA';
