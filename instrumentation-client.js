// WebMCP (document.modelContext): native where the browser ships it, the W3C polyfill everywhere else.
// The polyfill never replaces a native implementation. Runs before hydration, so pages can register tools on mount.
import "@w3c/webmcp-polyfill/auto";
