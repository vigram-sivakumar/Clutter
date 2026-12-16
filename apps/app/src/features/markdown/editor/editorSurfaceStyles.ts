// Both live editor and raster renderer load the same surface stylesheet owners.
import './MarkdownEditor.css';
// The raw-DOM task widget shares checkbox glyph states with the React control.
import '@components/checkbox/Checkbox.css';
// Shared embed/media CSS — genuinely used by more than one embed widget
// (Image, PDF, and/or Note), so no single widget's own `.ts` module
// imports it; imported once, centrally, from this shared surface entry instead. Each widget's
// own embed-specific CSS is imported directly by that widget's own module
// (ImageWidget.ts, PdfEmbedWidget.ts, NoteEmbedWidget.ts) instead of here.
import './codemirror/media-presentation/embedLayout.css';
import './codemirror/media-presentation/invalidEmbedCard.css';
// Shared native embed action groups and button chrome: explicit on both
// the live editor and raster surface, independent of widget import order.
import './codemirror/media-presentation/MediaFloatingControls.css';
