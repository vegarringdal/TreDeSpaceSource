/** App version — package.json's, or the APP_VERSION build override (dev /
 *  branch images: DEVBUILD- / BRANCHBUILD-<run>) — injected by vite `define`
 *  (vite.config.ts). */
declare const __APP_VERSION__: string;
/** `<branch>#<short commit>` of a container build (APP_BUILD_REF), '' for a
 *  local build — injected by vite `define`; read it through src/lib/appVersion. */
declare const __APP_BUILD_REF__: string;
