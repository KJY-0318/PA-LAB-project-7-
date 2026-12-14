const DB_NAME = "pa-experience-drafts";
const STORE = "drafts";

export function draftKey(userId, postId) {
  const user = String(userId || "").trim();
  if (!user) return "";
  return `${user}:${postId || "new"}`;
}

function openDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("indexedDB unavailable"));
      return;
    }
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("draft db"));
  });
}

function run(mode, fn) {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, mode);
        const store = tx.objectStore(STORE);
        const request = fn(store);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error || new Error("draft request"));
        tx.oncomplete = () => db.close();
        tx.onerror = () => {
          db.close();
          reject(tx.error || new Error("draft transaction"));
        };
      }),
  );
}

export async function readDraft(key) {
  if (!key) return null;
  try {
    return (await run("readonly", (store) => store.get(key))) || null;
  } catch {
    return null;
  }
}

export async function deleteDraft(key) {
  if (!key) return;
  try {
    await run("readwrite", (store) => store.delete(key));
  } catch {
    /* ignore */
  }
}

export async function writeDraft(key, record) {
  if (!key) return { ok: false, photosSaved: false };
  const withPhotos = { ...record, photos: record.photos || [], photosSaved: true };
  try {
    await run("readwrite", (store) => store.put(withPhotos, key));
    return { ok: true, photosSaved: true };
  } catch {
    try {
      await run("readwrite", (store) => store.put({ ...record, photos: [], photosSaved: false }, key));
      return { ok: true, photosSaved: false };
    } catch {
      return { ok: false, photosSaved: false };
    }
  }
}
