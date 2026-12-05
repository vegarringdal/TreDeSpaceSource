// The version the app shows, and the branch + commit it was built from.
// Both are baked in by vite `define` (vite.config.ts); under vitest neither
// is defined, so they are read through `typeof`.

/** The app version: package.json's, or the image tag a container build
 *  passes as APP_VERSION (DEVBUILD-<run>, BRANCHBUILD-<run>). */
export const APP_VERSION: string = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : 'dev';

/** `<branch>#<short commit>` a container build was made from (APP_BUILD_REF),
 *  or '' for a local build. */
export const APP_BUILD_REF: string = typeof __APP_BUILD_REF__ === 'string' ? __APP_BUILD_REF__ : '';

/** The version as the app shows it: "BRANCHBUILD-12 (ui/x#1a2b3c4)", or just
 *  the version when there is no build ref. */
export function versionLabel(version: string = APP_VERSION, buildRef: string = APP_BUILD_REF): string {
  return buildRef ? `${version} (${buildRef})` : version;
}
