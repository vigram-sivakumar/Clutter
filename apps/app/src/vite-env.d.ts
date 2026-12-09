/// <reference types="vite/client" />
/// <reference types="vite-plugin-svgr/client" />

/** Resolved versions of the parse-relevant dependencies, injected at build time (vite.config.ts). */
declare const __PARSE_DEPENDENCY_VERSIONS__: Record<string, string>;

interface ImportMetaEnv {
  /** Set to 'true' to expose window.__clutter_devtools in dev (see devtools/index.ts). */
  readonly VITE_DEVTOOLS?: string;
  /**
   * The address of Clutter's Unsplash proxy (workers/unsplash-proxy). Public, not a secret: the Unsplash Access Key
   * lives only in the Worker. Defaults to the deployed proxy; an empty value turns Unsplash off.
   */
  readonly VITE_UNSPLASH_PROXY_URL?: string;
  /** Enables the native Sparkle adapter only in direct-distribution builds. */
  readonly VITE_CLUTTER_SPARKLE_UPDATES?: '0' | '1';
  /** Opt-in dev-only local editor scroll diagnostics. */
  readonly VITE_CLUTTER_EDITOR_SCROLL_TRACE?: '0' | '1';
  /** Temporary dev-only A/B control, honoured only with editor scroll tracing enabled. */
  readonly VITE_CLUTTER_DISABLE_CARET_CLEARANCE?: '0' | '1';
}
