// WebOS — keeps track of which installed apps have an update, and updates them.
import { parseGitHubUrl, latestRev, updateFromGitHub } from './installer.js';
import { putApp } from './db.js';

/** How an app can be kept up to date. */
export function updateKind(app) {
  if (app.kind === 'link') return 'live'; // a website shortcut always shows the current site
  if (app.source === 'github' && parseGitHubUrl(app.sourceUrl || '')) return 'github';
  return 'manual'; // ZIP, folder or address: the person reinstalls it
}

/**
 * Looks at every GitHub app and says what is new. Returns Map(id → 'current' | 'update' | 'unknown' | 'error').
 * 'unknown' means the app was installed before WebOS tracked versions: updating it once fixes that.
 */
export async function checkUpdates(apps, onEach) {
  const out = new Map();
  for (const a of apps) {
    if (updateKind(a) !== 'github') continue;
    let state;
    try {
      const rev = await latestRev(a.sourceUrl);
      state = !a.rev ? 'unknown' : rev === a.rev ? 'current' : 'update';
    } catch {
      state = 'error';
    }
    out.set(a.id, state);
    onEach?.(a, state);
  }
  return out;
}

/** Updates one app. Resolves to the new record. */
export async function updateApp(app, onProgress) {
  const rec = await updateFromGitHub(app, onProgress);
  rec.lastChecked = Date.now();
  await putApp(rec);
  return rec;
}
