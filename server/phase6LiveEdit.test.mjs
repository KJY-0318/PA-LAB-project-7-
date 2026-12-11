import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const sql = readFileSync(new URL("../supabase/phase6-approved-live-edit.sql", import.meta.url), "utf8");
const handler = readFileSync(new URL("./aiHandler.js", import.meta.url), "utf8");
const write = readFileSync(new URL("../src/pages/Write.jsx", import.meta.url), "utf8");

const setFn = sql.slice(sql.indexOf("function public.set_post_media"), sql.indexOf("function public.list_media_counts"));
const saveFn = sql.slice(sql.indexOf("function public.save_my_post"), sql.indexOf("function public.begin_post_media"));
const prepareFn = sql.slice(sql.indexOf("function public.prepare_post_media"), sql.indexOf("function public.set_post_media"));
const beginFn = sql.slice(sql.indexOf("function public.begin_post_media"), sql.indexOf("function public.prepare_post_media"));
const aiFn = sql.slice(sql.indexOf("function public.apply_post_ai"));

assert.match(setFn, /revision_id is null and not \(id = any \(v_keep\)\)/);
assert.doesNotMatch(setFn, /revision_id = null/);
assert.match(setFn, /jsonb_array_length\(p_items\) > 10/);
assert.match(setFn, /submitted_by is distinct from auth\.uid\(\) and not public\.is_admin\(\)/);
assert.match(prepareFn, /revision_id is null and state in \('pending', 'ready'\)/);
assert.match(prepareFn, /v_count >= 20/);
assert.match(setFn, /m\.state = 'ready' and m\.revision_id is null/);
assert.match(beginFn, /media_pending = true/);
assert.doesNotMatch(beginFn, /edit_version = edit_version \+ 1/);
assert.match(saveFn, /submitted_by is distinct from auth\.uid\(\)/);
assert.match(saveFn, /preparation_process/);
assert.match(saveFn, /difficulties/);
assert.match(saveFn, /advice_to_juniors/);
assert.match(saveFn, /job_detail/);
assert.match(saveFn, /related_courses/);
assert.match(saveFn, /author_live_snapshot/);
assert.match(saveFn, /status = '반려'/);
assert.match(saveFn, /관리자 승인 없이 종료된 수정본/);
assert.doesNotMatch(saveFn, /set status = '승인'/);
assert.match(saveFn, /작성자 즉시 수정\. 관리자 재승인 기록이 아닙니다\./);
assert.match(aiFn, /auth\.uid\(\) is null/);
assert.match(aiFn, /submitted_by is distinct from auth\.uid\(\)/);
assert.match(sql, /revoke all on function public\.apply_post_ai\(uuid, integer, text, text\[\], text\[\], text\) from public, anon/);
assert.match(sql, /grant execute on function public\.apply_post_ai\(uuid, integer, text, text\[\], text\[\], text\) to authenticated/);
assert.doesNotMatch(sql, /grant execute on function public\.apply_post_ai\(uuid, integer, text, text\[\], text\[\], text\) to anon/);
assert.match(aiFn, /pa\.writing_ai/);
assert.match(aiFn, /edit_version is distinct from p_edit_version/);
assert.match(handler, /requireAdminOrAuthor/);
assert.match(write, /generateAi\(editId, \{ force: true \}\)/);

function keptAfterSave(rows, keepIds) {
  return rows.filter((row) => row.revisionId || keepIds.includes(row.id));
}

const rows = [
  { id: "live-kept", revisionId: null },
  { id: "live-removed", revisionId: null },
  { id: "revision-photo", revisionId: "old-revision" },
];
const kept = keptAfterSave(rows, ["live-kept"]);
assert.deepEqual(kept.map((row) => row.id), ["live-kept", "revision-photo"]);

function canReplace(readyCount, removeCount, addCount) {
  const pendingDuringUpload = addCount;
  const finalCount = readyCount - removeCount + addCount;
  return pendingDuringUpload <= 10 && finalCount <= 10 && finalCount >= 0;
}
assert.equal(canReplace(10, 2, 2), true);
assert.equal(canReplace(10, 0, 1), false);

function versionsAfterEdit({ body, photos }) {
  let version = 4;
  if (body) version += 1;
  const beginVersion = version;
  if (photos) version += 1;
  return { beginVersion, aiVersion: version };
}
assert.deepEqual(versionsAfterEdit({ body: true, photos: true }), { beginVersion: 5, aiVersion: 6 });

const closeSql = readFileSync(new URL("../supabase/phase6b-close-open-revision.sql", import.meta.url), "utf8");
assert.match(closeSql, /posts_a_close_open_revision/);
assert.match(closeSql, /status = '반려'/);
assert.match(closeSql, /pa\.applying_revision/);
assert.doesNotMatch(closeSql, /delete from public\.post_revisions/);

console.log("phase6 live edit rules ok");
