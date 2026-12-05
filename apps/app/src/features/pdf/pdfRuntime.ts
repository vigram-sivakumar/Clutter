// Loaded only by pdfWorker.ts on first PDF demand. Worker configuration
// precedes all document opens; the page-render implementation stays shared.
import { GlobalWorkerOptions, getDocument, PDFDataRangeTransport } from 'pdfjs-dist';
import pdfWorkerSrc from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

GlobalWorkerOptions.workerSrc = pdfWorkerSrc;

export { getDocument, PDFDataRangeTransport };
export { renderPdfPage } from './pdfPageRendererImpl';
