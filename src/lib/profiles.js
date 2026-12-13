// Client of the profiles server (docs/profiles.md): the API calls and the saver that keeps the server's copy of the
// learner's data current. No React; App.jsx owns the store and hands the saver its callbacks.
import { mergeLearner } from './learner.js';

// kind: 'offline' (no answer, or a server error: try again later), 'fatal' (400 or 413: trying again cannot help),
// 'gone' (unknown profile), 'taken' (the name is in use).
class ProfileError extends Error {
  constructor(kind, message) { super(message); this.kind = kind; }
}

const KEEPALIVE_MAX = 60000; // browsers refuse keepalive requests with larger bodies
const url = (base, path) => base.replace(/\/?$/, '/') + path;

async function call(fetchFn, base, path, { method = 'GET', body, keepalive = false } = {}) {
  let r;
  try {
    r = await fetchFn(url(base, path), { method, cache: 'no-store', keepalive, headers: body ? { 'Content-Type': 'application/json' } : undefined, body });
  } catch (e) { throw new ProfileError('offline', e.message); }
  let json = null;
  try { json = await r.json(); } catch (e) { /* no JSON body */ }
  if (r.ok || r.status === 409) return { status: r.status, json };
  const msg = (json && json.error) || 'HTTP ' + r.status;
  if (r.status === 400 || r.status === 413) throw new ProfileError('fatal', msg);
  if (r.status === 404) throw new ProfileError('gone', msg);
  throw new ProfileError('offline', msg);
}
const browserFetch = (u, o) => fetch(u, o);

// [{id, name, emoji, learned, okTotal, achievements, week}], best week first.
export async function listProfiles(base, fetchFn = browserFetch) {
  return (await call(fetchFn, base, 'profiles')).json;
}
// {id, name, emoji, rev}; ProfileError 'taken' when the name is in use.
export async function createProfile(base, { name, emoji }, fetchFn = browserFetch) {
  const r = await call(fetchFn, base, 'profiles', { method: 'POST', body: JSON.stringify({ name, emoji }) });
  if (r.status === 409) throw new ProfileError('taken', 'name taken');
  return r.json;
}
// {id, name, emoji, rev, data}; data is null before the profile's first save.
export async function loadProfile(base, id, fetchFn = browserFetch) {
  return (await call(fetchFn, base, 'profiles/' + encodeURIComponent(id))).json;
}

// One save of snap {profileId, rev, data, merge}. When another copy was saved meanwhile (409), merges it in (snap.data
// preferred) and saves again with its revision. Returns {rev, merged}: merged is the data now on the server when it
// differs from snap.data, else null.
export async function saveLearner(base, snap, fetchFn = browserFetch, { keepalive = false } = {}) {
  let { rev, data } = snap, merged = null;
  for (let tries = 0; tries < 3; tries++) {
    const body = JSON.stringify({ rev, data, ...(snap.merge ? { merge: true } : {}) });
    const r = await call(fetchFn, base, 'profiles/' + encodeURIComponent(snap.profileId), { method: 'PUT', body, keepalive: keepalive && body.length <= KEEPALIVE_MAX });
    if (r.status !== 409) return { rev: r.json.rev, merged };
    data = merged = mergeLearner(data, r.json.data);
    rev = r.json.rev;
  }
  throw new ProfileError('offline', 'saved elsewhere at the same time');
}

// Keeps the server's copy current with one request in flight at a time.
//   save(snap, {keepalive}): saveLearner bound to the server; snapshot(): {profileId, rev, data, merge} to save, or null
//   when nothing needs saving; current(): the store's profile id (a response for another profile is dropped);
//   apply(result, snap): the app records the result; onError(error | null): null after a successful save.
// changed(): save after `delay` ms without further changes. flush({keepalive}): save now. settle(): wait for the request
// in flight, then save what is left; true when everything is saved. After a 400 or 413 the saver stops (stopped() is
// true) until reset().
export function createSaver({ save, snapshot, current, apply, onError, delay = 3000, retry = 30000 }) {
  let timer = 0, flight = null, again = false, stopped = false;
  function schedule(ms) { clearTimeout(timer); timer = setTimeout(() => { timer = 0; run(); }, ms); }
  function run(opts) {
    if (stopped) return Promise.resolve(false);
    if (flight) { again = true; return flight; }
    const snap = snapshot();
    if (!snap) return Promise.resolve(true);
    flight = save(snap, opts).then(r => {
      if (current() !== snap.profileId) return true;
      apply(r, snap);
      onError(null);
      return true;
    }, e => {
      if (current() !== snap.profileId) return false;
      if (e.kind === 'fatal') stopped = true;
      else if (e.kind === 'offline') schedule(retry);
      onError(e);
      return false;
    }).finally(() => {
      flight = null;
      if (again) { again = false; run(); }
    });
    return flight;
  }
  return {
    changed() { if (!stopped) schedule(delay); },
    flush(opts) { clearTimeout(timer); timer = 0; return run(opts); },
    async settle() {
      clearTimeout(timer); timer = 0;
      while (flight) await flight;
      return run();
    },
    cancel() { clearTimeout(timer); timer = 0; again = false; },
    stopped: () => stopped,
    reset() { stopped = false; },
  };
}
