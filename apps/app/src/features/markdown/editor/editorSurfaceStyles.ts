// Both live editor and raster renderer load the same surface stylesheet owners.
import './MarkdownEditor.css';
// The raw-DOM task widget shares checkbox glyph states with the React control.
import '@components/checkbox/Checkbox.css';
// Shared embed/media CSS — genuinely used by more than one embed widget
// (Image, PDF, and/or Note), so no single widget's own `.ts` module
// imports it; imported once, centrally, from this shared surface entry instead. Each widget's
// own embed-specific CSS is imported directly by that widget's own module
// (ImageWidget.ts, PdfEmbedWidget.ts, NoteEmbedWidget.ts) instead of here.
import './codemirror/mediaPresentation/embedLayout.css';
import './codemirror/mediaPresentation/invalidEmbedCard.css';
// The inline media widgets' own floating controls (ImageWidget.ts and
// PdfEmbedWidget.ts's broken/invalid card, raw CM6 DOM) style themselves
// via `.cm-media-controls`/`.cm-media-control` — MarkdownEditor.css only
// carries this file's own CM6-specific rules on top of those classes now;
// the shared chrome itself lives here, imported explicitly so the inline
// widgets' styling doesn't depend on whichever other component happens to
// import it (currently ImageOverlay, but that's an implementation detail
// this file's own raw-DOM consumers shouldn't rely on transitively).
import './codemirror/mediaPresentation/MediaFloatingControls.css';
