/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/vanillajs" />

/** Build-time marker injected by `define` in vite.config.ts. */
declare const __APP_BUILD__: { readonly version: string; readonly builtAt: string; readonly label: string }
