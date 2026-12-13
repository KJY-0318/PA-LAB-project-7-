import { getSupabase } from "./supabaseClient";
import { MAX_PHOTO_BYTES, photoAcceptError, sniffImageMime } from "./mediaRules";

function payloadOf(data) {
  return typeof data === "string" ? JSON.parse(data) : data;
}

async function readHead(file) {
  const buffer = await file.slice(0, 16).arrayBuffer();
  return new Uint8Array(buffer);
}

export async function compressImage(file) {
  const head = await readHead(file);
  const sniffed = sniffImageMime(head);
  const error = photoAcceptError({ mime: sniffed, size: file.size, count: 1 });
  if (error) throw new Error(error);
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { alpha: false });
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.82));
  if (!blob || blob.size <= 0 || blob.size > MAX_PHOTO_BYTES) {
    throw new Error("사진을 줄인 뒤에도 5MB를 넘습니다. 다른 사진을 선택해 주세요.");
  }
  const check = new Uint8Array(await blob.slice(0, 3).arrayBuffer());
  if (sniffImageMime(check) !== "image/jpeg") throw new Error("이미지 형식을 확인하지 못했습니다.");
  return blob;
}

export { mediaRevisionId } from "./mediaRules";

function mediaRequestError(res, payload) {
  const err = new Error(payload?.error || "사진을 불러오지 못했습니다.");
  err.code = payload?.code || (res.status === 403 || res.status === 401 ? "forbidden" : res.status === 502 ? "sign" : "catalog");
  err.sign = payload?.sign;
  err.httpStatus = res.status;
  return err;
}

async function requestSignedMedia(body) {
  const supabase = getSupabase();
  const token = supabase ? (await supabase.auth.getSession()).data?.session?.access_token : "";
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch("/api/media-urls", { method: "POST", headers, body: JSON.stringify(body) });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok || payload?.ok === false) {
    throw mediaRequestError(res, payload);
  }
  const items = Array.isArray(payload.items) ? payload.items : [];
  if (missingSignedUrl(items)) {
    const err = new Error("사진 주소를 발급하지 못했습니다.");
    err.code = "sign";
    err.httpStatus = res.status;
    throw err;
  }
  return items;
}

export function watchPostMedia(postId, revisionId, onRows, onError) {
  let stopped = false;
  let seq = 0;
  async function load(attempt) {
    const ticket = ++seq;
    try {
      const rows = await listPostMedia(postId, revisionId);
      if (stopped || ticket !== seq) return;
      onRows(rows);
    } catch (err) {
      if (stopped || ticket !== seq) return;
      if (attempt < 2) {
        setTimeout(() => {
          if (!stopped) load(attempt + 1);
        }, 500);
        return;
      }
      onError(err);
    }
  }
  load(0);
  const timer = setInterval(() => load(0), 120000);
  function stop() {
    stopped = true;
    clearInterval(timer);
  }
  stop.reload = () => {
    if (!stopped) load(0);
  };
  return stop;
}

function missingSignedUrl(items) {
  return items.length > 0 && items.every((row) => !row.url);
}

export async function listPostMedia(postId, revisionId = null) {
  if (!postId) return [];
  const items = await requestSignedMedia({ kind: "post", postId, revisionId });
  return items.map((row) => ({
    ...row,
    id: String(row.id || row.mediaId || ""),
    url: row.url || "",
    caption: row.caption || "",
    revision_id: row.revision_id ?? row.revisionId ?? null,
    published: Boolean(row.published),
  }));
}

export async function mediaCounts(ids) {
  const supabase = getSupabase();
  const unique = [...new Set((ids || []).filter(Boolean))];
  if (!supabase || !unique.length) return {};
  const counts = {};
  for (let index = 0; index < unique.length; index += 100) {
    const slice = unique.slice(index, index + 100);
    const { data, error } = await supabase.rpc("list_media_counts", { p_ids: slice });
    if (error) return counts;
    const rows = typeof data === "string" ? JSON.parse(data) : data;
    for (const row of rows || []) counts[row.post_id] = Number(row.count) || 0;
  }
  return counts;
}

export const CLEANUP_PENDING_MESSAGE = "게시글이 삭제되었습니다. 첨부 사진은 정리 대기 중입니다.";

export async function removePaths(paths) {
  const supabase = getSupabase();
  const list = (paths || []).filter(Boolean);
  if (!supabase || !list.length) return;
  const { data } = await supabase.auth.getSession();
  const token = data?.session?.access_token;
  if (!token) throw new Error("사진 파일을 삭제하려면 로그인이 필요합니다.");
  const res = await fetch("/api/media-cleanup", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ paths: list }),
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok || payload?.ok === false) {
    throw new Error(payload?.error || "사진 파일 삭제를 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.");
  }
}

export async function retryMediaCleanup() {
  const supabase = getSupabase();
  if (!supabase) return;
  const { data } = await supabase.rpc("list_media_cleanup");
  const paths = payloadOf(data);
  if (Array.isArray(paths) && paths.length) await removePaths(paths);
}

export async function deletePostRemote(id, version, reason) {
  const supabase = getSupabase();
  const { data, error } = await supabase.rpc("delete_post", {
    p_id: id,
    p_reason: reason || "",
    p_version: version,
  });
  if (error) throw new Error(error.message);
  const payload = payloadOf(data);
  if (!payload?.ok) {
    throw new Error(payload?.code === "conflict" ? "다른 수정이 먼저 저장되었습니다. 다시 열어 주세요." : "게시글을 삭제할 수 없습니다.");
  }
  const paths = Array.isArray(payload.paths) ? payload.paths.filter(Boolean) : [];
  if (!paths.length) return { ...payload, cleanupPending: false };
  try {
    await removePaths(paths);
    return { ...payload, cleanupPending: false };
  } catch {
    try {
      await removePaths(paths);
      return { ...payload, cleanupPending: false };
    } catch {
      return { ...payload, cleanupPending: true };
    }
  }
}

export async function uploadEditorFiles(postId, pendingIds, files, uploaded, { version, revisionVersion = null, onUploaded }) {
  const supabase = getSupabase();
  const next = { ...uploaded };
  const started = payloadOf((await supabase.rpc("begin_post_media", {
    p_post_id: postId,
    p_version: version,
    p_revision_version: revisionVersion,
  })).data);
  if (!started?.ok) {
    const error = new Error(started?.code === "conflict" ? "다른 수정이 먼저 저장되었습니다. 다시 열어 주세요." : "사진을 수정할 수 없습니다.");
    error.keepDraft = true;
    throw error;
  }
  for (const tmpId of pendingIds) {
    if (next[tmpId]) continue;
    const item = files.get(tmpId);
    const source = item?.blob || item?.file;
    if (!source) {
      const error = new Error("사진 파일을 찾지 못했습니다. 작성 내용은 이 화면에 남아 있습니다.");
      error.keepDraft = true;
      throw error;
    }
    const blob = await compressImage(source);
    const prepared = payloadOf((await supabase.rpc("prepare_post_media", {
      p_post_id: postId,
      p_for_revision: started.mode === "revision",
      p_version: started.edit_version,
      p_revision_version: started.revision_version,
    })).data);
    if (!prepared?.ok) {
      const error = new Error("사진 업로드를 시작하지 못했습니다. 같은 글에서 다시 시도해 주세요.");
      error.keepDraft = true;
      throw error;
    }
    const uploadedFile = await supabase.storage.from("post-media").upload(prepared.path, blob, {
      contentType: "image/jpeg",
      upsert: false,
    });
    if (uploadedFile.error) {
      const error = new Error(uploadedFile.error.message);
      error.keepDraft = true;
      throw error;
    }
    const finalized = payloadOf((await supabase.rpc("finalize_post_media", {
      p_id: prepared.id,
      p_caption: "",
      p_sort: 0,
      p_bytes: blob.size,
      p_type: "image/jpeg",
    })).data);
    if (!finalized?.ok) {
      const error = new Error("사진 정보를 저장하지 못했습니다. 같은 글에서 다시 시도해 주세요.");
      error.keepDraft = true;
      throw error;
    }
    next[tmpId] = prepared.id;
    onUploaded?.(tmpId, prepared.id);
  }
  return { uploaded: next, version: started.edit_version, revisionVersion: started.revision_version ?? null };
}

export async function syncPostPhotos(postId, items, { version, revisionVersion = null, onProgress }) {
  const supabase = getSupabase();
  const started = payloadOf((await supabase.rpc("begin_post_media", {
    p_post_id: postId,
    p_version: version,
    p_revision_version: revisionVersion,
  })).data);
  if (!started?.ok) {
    throw new Error(started?.code === "conflict" ? "다른 수정이 먼저 저장되었습니다. 다시 열어 주세요." : "사진을 수정할 수 없습니다.");
  }
  const forRevision = started.mode === "revision";
  const ready = [];
  let index = 0;
  for (const item of items) {
    if (item.id && !item.file) {
      ready.push({ id: item.id, caption: item.caption || "" });
      continue;
    }
    onProgress?.({ name: item.name, status: "압축 중" });
    const blob = await compressImage(item.file);
    const prepared = payloadOf((await supabase.rpc("prepare_post_media", {
      p_post_id: postId,
      p_for_revision: forRevision,
      p_version: started.edit_version,
      p_revision_version: started.revision_version,
    })).data);
    if (!prepared?.ok) {
      const error = new Error(prepared?.code === "limit" ? "사진은 10장까지 첨부할 수 있습니다." : "사진 업로드를 시작하지 못했습니다.");
      error.editVersion = started.edit_version;
      error.revisionVersion = started.revision_version;
      throw error;
    }
    onProgress?.({ name: item.name, status: "업로드 중" });
    const uploaded = await supabase.storage.from("post-media").upload(prepared.path, blob, {
      contentType: "image/jpeg",
      upsert: false,
    });
    if (uploaded.error) {
      const error = new Error(uploaded.error.message);
      error.editVersion = started.edit_version;
      error.revisionVersion = started.revision_version;
      throw error;
    }
    const finalized = payloadOf((await supabase.rpc("finalize_post_media", {
      p_id: prepared.id,
      p_caption: item.caption || "",
      p_sort: index,
      p_bytes: blob.size,
      p_type: "image/jpeg",
    })).data);
    if (!finalized?.ok) {
      const error = new Error("사진 정보를 저장하지 못했습니다.");
      error.editVersion = started.edit_version;
      error.revisionVersion = started.revision_version;
      throw error;
    }
    ready.push({ id: prepared.id, caption: item.caption || "" });
    index += 1;
  }
  const saved = payloadOf((await supabase.rpc("set_post_media", {
    p_post_id: postId,
    p_items: ready,
    p_version: started.edit_version,
    p_revision_version: started.revision_version,
  })).data);
  if (!saved?.ok) {
    const error = new Error(saved?.code === "conflict" ? "다른 수정이 먼저 저장되었습니다. 다시 열어 주세요." : "사진 순서를 저장하지 못했습니다.");
    error.editVersion = started.edit_version;
    error.revisionVersion = started.revision_version;
    throw error;
  }
  const paths = Array.isArray(saved.paths) ? saved.paths.filter(Boolean) : [];
  let cleanupError = "";
  if (paths.length) {
    try {
      await removePaths(paths);
    } catch (err) {
      cleanupError = err?.message || "사진 파일을 삭제하지 못했습니다.";
    }
  }
  return {
    edit_version: saved.edit_version,
    revision_version: saved.revision_version ?? null,
    paths,
    cleanupPending: Boolean(cleanupError),
    cleanupError,
  };
}
