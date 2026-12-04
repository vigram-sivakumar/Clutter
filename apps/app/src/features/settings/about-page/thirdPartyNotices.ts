import notices from '../../../../src-tauri/THIRD-PARTY-NOTICES.txt?raw';

// The native SDK is only present in Sparkle integration/direct builds.
// Common notices already include the bundled fonts and PDF.js.
export default __SPARKLE_LICENSE__
  ? notices + '\n\nSparkle\n\n' + __SPARKLE_LICENSE__
  : notices;
