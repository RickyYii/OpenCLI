import { createHash } from 'node:crypto';
import * as os from 'node:os';
import * as path from 'node:path';

/**
 * Root OpenCLI user config/runtime directory.
 * Honors non-empty `OPENCLI_CONFIG_DIR`, otherwise falls back to `<homeDir>/.opencli`.
 */
export function getOpenCliConfigDir(homeDir: string = os.homedir()): string {
  const override = process.env.OPENCLI_CONFIG_DIR?.trim();
  if (override) return path.resolve(override);
  return path.join(homeDir, '.opencli');
}

/** Root OpenCLI user config file path: `<configDir>/config.json`. */
export function getOpenCliConfigPath(homeDir?: string): string {
  return path.join(getOpenCliConfigDir(homeDir), 'config.json');
}

/** User adapter overrides directory: `<configDir>/clis`. */
export function getUserClisDir(homeDir?: string): string {
  return path.join(getOpenCliConfigDir(homeDir), 'clis');
}

/** Cache directory: honors `OPENCLI_CACHE_DIR`, otherwise `<configDir>/cache`. */
export function getOpenCliCacheDir(homeDir?: string): string {
  const override = process.env.OPENCLI_CACHE_DIR?.trim();
  if (override) return path.resolve(override);
  return path.join(getOpenCliConfigDir(homeDir), 'cache');
}

/** Per-session cache file: `<cacheDir>/<kind>/<name>.json`. */
export function getSessionCachePath(kind: string, scope: string, baseDir: string = getOpenCliCacheDir()): string {
  let name = scope.replace(/[^a-zA-Z0-9_-]+/g, '_');
  // Every non-ASCII character becomes `_`, so `工作` and `购物` would share one
  // file. Such names also get a digest; ASCII names keep the file they have.
  if (/[^\x00-\x7f]/.test(scope)) {
    name = `${name.slice(0, 100)}-${createHash('sha256').update(scope).digest('hex').slice(0, 12)}`;
  }
  return path.join(baseDir, kind, `${name}.json`);
}
