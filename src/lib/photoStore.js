const listeners = new Set();

let snapshot = {
  files: new Map(),
  photos: [],
  status: "ready",
  reason: "",
  tick: 0,
};

export function getPhotoSnapshot() {
  return snapshot;
}

export function subscribePhotoStore(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function publishPhotoCatalog(next) {
  snapshot = {
    files: next.files || snapshot.files,
    photos: Array.isArray(next.photos) ? next.photos : snapshot.photos,
    status: next.status || snapshot.status,
    reason: next.reason || "",
    tick: snapshot.tick + 1,
  };
  listeners.forEach((fn) => fn());
}
