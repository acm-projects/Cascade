// Start loading the Editor's or Export's data the moment you click to go there, instead of after the page
// change has covered the screen and the new page has drawn itself. The page then picks up the request that's
// already on its way (take()) rather than asking again.
//
// Each prefetched answer is used once and only for a short while, so a page never shows something old.
// A draft that's saved after its prefetch began is thrown away (trackSave), so the page can't open on edits
// from before your last change.
import { clipKey, combinable, flattenClips } from "../features/editor/clips.js";
import { loadPicks, pickedClips } from "../features/export/exportPicks.js";

const FRESH_MS = 20000;
const waiting = new Map();      // key -> { promise, at }
const saving = new Set();       // draft saves still on their way
const missed = new Set();       // keys a page asked for before the prefetch had them (it fetched them itself)

export const indexKey = (projectId) => `index:${projectId}`;
export const projectKey = (projectId) => `project:${projectId}`;
export const combineKey = (projectId) => `combine:${projectId}`;
export const draftKey = (projectId, jobId, index) => `draft:${projectId}:${jobId}:${index}`;

function put(key, promise) {
  promise.catch(() => {});   // (a failed prefetch is only reported if a page takes it)
  waiting.set(key, { promise, at: Date.now() });
}

/** The prefetched promise for this key, or undefined: then ask the server as usual. It's handed out for
 *  one second after it's first taken (React's dev mode runs a page's loading effect twice), then forgotten. */
export function take(key) {
  const entry = waiting.get(key);
  if (!entry || Date.now() - entry.at > FRESH_MS) { waiting.delete(key); missed.add(key); return undefined; }
  if (!entry.taken) {
    entry.taken = true;
    setTimeout(() => { if (waiting.get(key) === entry) waiting.delete(key); }, 1000);
  }
  return entry.promise;
}

/** Wrap a save the next page depends on (like the clips picked in AI Studio): page loads started on a click
 *  wait for it to finish first. */
export function trackWrite(promise) {
  saving.add(promise);
  const done = () => { saving.delete(promise); };
  promise.then(done, done);
  return promise;
}

/** Wrap a draft save: any prefetched copy of that draft is now out of date. */
export function trackSave(key, promise) {
  waiting.delete(key);
  saving.add(promise);
  const done = () => { saving.delete(promise); };
  promise.then(done, done);
  return promise;
}

// The clip each page opens on first (the same choices EditorPage.jsx and ExportPage.jsx make)
export function editorFirstClip(index) {
  const list = flattenClips(index);
  return (index.selection && list.find((clip) => clipKey(clip) === clipKey(index.selection))) || list[0];
}
export function exportFirstClip(index, picks) {
  const shown = pickedClips(flattenClips(index), picks);
  return shown.find((clip) => clip.demo && clip.edited_seconds) || shown[0];
}

/** Called by leafNavigate: if `to` is a project's Editor or Export page, start fetching what it needs. */
export function prefetchPage(api, to, state) {
  const match = /^\/projects\/([^/]+)\/(editor|export)\/?$/.exec(to);
  if (!api || !match) return;
  const [, projectId, page] = match;
  waiting.clear();
  missed.clear();
  // (after any save still on its way, like the clips you just picked in AI Studio: otherwise the list could miss them)
  const index = Promise.allSettled([...saving]).then(() => api.getEditorIndex(projectId, { selectedOnly: true }));
  put(indexKey(projectId), index);
  put(projectKey(projectId), api.getProject(projectId));
  if (page === "editor" && state?.combine) {
    // "Combine & edit" from AI Studio: join the picked clips right away (the Editor would do exactly this once it
    // had the list), then load the new list and the joined clip's edits, all while the screen is still covered
    // (AI Studio sends its picks along: then the join starts once those picks are saved, without the list first)
    const picks = Array.isArray(state.combine) ? Promise.allSettled([...saving]).then(() => state.combine)
      : index.then((result) => combinable(flattenClips(result)));
    picks.then((parts) => {
      if (parts.length < 2) return;
      const made = api.combineClips(projectId, parts);
      put(combineKey(projectId), made);
      made.then((clip) => {
        put(indexKey(projectId), api.getEditorIndex(projectId, { selectedOnly: true }));
        put(draftKey(projectId, clip.job_id, clip.clip_index), api.getDraft(projectId, clip.job_id, clip.clip_index));
      }, () => {});
    }, () => {});
    return;
  }
  // The first clip's edits, as soon as the list says which clip that is (after any save still on its way)
  index.then(async (result) => {
    const first = page === "editor" ? editorFirstClip(result) : exportFirstClip(result, state?.picks ?? loadPicks(projectId));
    if (!first) return;
    await Promise.allSettled([...saving]);
    const key = draftKey(projectId, first.job_id, first.clip_index);
    if (missed.has(key)) return;   // too late: the page already loaded it
    put(key, api.getDraft(projectId, first.job_id, first.clip_index));
  }).catch(() => {});
}
