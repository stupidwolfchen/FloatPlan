/**
 * Build-time version & commit metadata injected by Vite (#92 P0).
 * Ensures Desktop App and Web Demo always display the exact same version + short commit hash.
 */

declare const __FP_APP_VERSION__: string | undefined;
declare const __FP_GIT_COMMIT__: string | undefined;

export interface BuildInfo {
  version: string;
  commit: string;
  label: string;
}

const version = typeof __FP_APP_VERSION__ === 'string' && __FP_APP_VERSION__ ? __FP_APP_VERSION__ : '0.2.0';
const commit = typeof __FP_GIT_COMMIT__ === 'string' && __FP_GIT_COMMIT__ ? __FP_GIT_COMMIT__ : 'dev';

export const BUILD_INFO: BuildInfo = {
  version,
  commit,
  label: `v${version} (${commit})`,
};
