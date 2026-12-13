import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { canDeletePost, mediaRevisionId, photoAcceptError, resubmitSteps, sniffImageMime, visibleMedia } from "../src/lib/mediaRules.js";
import { SERVICE_ROLE_ENV, absoluteSignedUrl, confirmedCleanupPaths, fetchWithoutSecretBearer, isNewSecretKey, mergeSignedRows, normalizeServiceKey, readProjectServiceKey, removedPaths, serviceKeyKind, signedUrlFromStorageItem, storageDetail, storageObjectMissing } from "./mediaCleanup.js";

assert.equal(signedUrlFromStorageItem({ signedURL: "https://signed.example/a" }), "https://signed.example/a");
assert.equal(signedUrlFromStorageItem({ signedUrl: "https://signed.example/b" }), "https://signed.example/b");
assert.equal(signedUrlFromStorageItem({ path: "p/x.jpg" }), "");
assert.equal(serviceKeyKind(""), "empty");
assert.equal(serviceKeyKind("sb_secret_abc"), "secret");
assert.equal(absoluteSignedUrl("https://example.supabase.co/storage/v1", { signedURL: "/object/sign/post-media/p/a.jpg?token=x" }), "https://example.supabase.co/storage/v1/object/sign/post-media/p/a.jpg?token=x");
const merged = mergeSignedRows(
  [{ id: "1", path: "p/a.jpg" }, { id: "2", path: "p/b.jpg" }],
  [{ path: "p/a.jpg", signedUrl: "https://signed.example/a" }, { path: "p/b.jpg", error: "Object not found" }],
  "https://example.supabase.co/storage/v1",
);
assert.equal(merged[0].url, "https://signed.example/a");
assert.equal(merged[1].signCode, "missing");
assert.equal(readProjectServiceKey("."), "");

assert.equal(sniffImageMime(Uint8Array.from([0xff, 0xd8, 0xff, 0x00])), "image/jpeg");
assert.equal(sniffImageMime(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), "image/png");
assert.equal(
  sniffImageMime(Uint8Array.from([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50])),
  "image/webp"
);
assert.equal(sniffImageMime(Uint8Array.from([0x25, 0x50, 0x44, 0x46])), "");
assert.equal(photoAcceptError({ mime: "image/gif", size: 100, count: 1 }), "JPG, PNG, WebP 이미지만 첨부할 수 있습니다.");
assert.equal(photoAcceptError({ mime: "image/jpeg", size: 5 * 1024 * 1024 + 1, count: 1 }), "사진 한 장은 5MB 이하여야 합니다.");
assert.equal(photoAcceptError({ mime: "image/png", size: 10, count: 11 }), "사진은 게시글당 10장까지 첨부할 수 있습니다.");
assert.equal(photoAcceptError({ mime: "image/webp", size: 10, count: 10 }), "");

assert.equal(canDeletePost({ userId: "a", isAdmin: false, ownerId: "a" }), true);
assert.equal(canDeletePost({ userId: "a", isAdmin: true, ownerId: "b" }), true);
assert.equal(canDeletePost({ userId: "a", isAdmin: false, ownerId: "b" }), false);
assert.equal(canDeletePost({ userId: "", isAdmin: false, ownerId: "a" }), false);

const hidden = visibleMedia({
  isAdmin: false,
  isOwner: false,
  postPublic: false,
  items: [{ id: "1", published: true, revisionId: null }],
});
assert.equal(hidden.length, 0);
const ownerSeesDraft = visibleMedia({
  isAdmin: false,
  isOwner: true,
  postPublic: false,
  items: [{ id: "1", published: false, revisionId: "r" }],
});
assert.equal(ownerSeesDraft.length, 1);
assert.deepEqual(removedPaths([{ name: "p/a.jpg" }, { path: "p/b.jpg" }, {}]), ["p/a.jpg", "p/b.jpg"]);
assert.deepEqual(confirmedCleanupPaths(["a", "b"], [], ["a", "b"]), []);
assert.deepEqual(confirmedCleanupPaths(["a", "b"], [], []), ["a", "b"]);
assert.deepEqual(confirmedCleanupPaths(["a", "b"], [{ name: "a" }], ["b"]), ["a"]);
assert.equal(storageObjectMissing({ message: "Object not found", statusCode: 404 }), true);
assert.deepEqual(resubmitSteps({ bodySaved: false, formDirty: true, photosTouched: false, pendingCleanup: [] }), { saveBody: true, syncPhotos: false, retryCleanup: false });
assert.deepEqual(resubmitSteps({ bodySaved: true, formDirty: false, photosTouched: false, pendingCleanup: [] }), { saveBody: false, syncPhotos: false, retryCleanup: false });
assert.deepEqual(resubmitSteps({ bodySaved: true, formDirty: false, photosTouched: true, pendingCleanup: [] }), { saveBody: false, syncPhotos: true, retryCleanup: false });
assert.deepEqual(resubmitSteps({ bodySaved: true, formDirty: false, photosTouched: false, pendingCleanup: ["p/a.jpg"] }), { saveBody: false, syncPhotos: false, retryCleanup: true });
assert.equal(mediaRevisionId({ id: "rev", status: "반려" }), null);
assert.equal(mediaRevisionId({ id: "rev", status: "검토대기" }), "rev");
assert.equal(storageObjectMissing({ message: "permission denied" }), false);
assert.equal(storageDetail({ message: "Invalid Compact JWS" }), "Invalid Compact JWS");
assert.equal(storageDetail({ message: "bad service_role token" }), "Storage 인증에 실패했습니다.");
assert.equal(normalizeServiceKey("  \"sb_secret_example\"  "), "sb_secret_example");
assert.equal(isNewSecretKey("sb_secret_example"), true);
assert.equal(isNewSecretKey("eyJhbGciOiJIUzI1NiJ9.payload.sig"), false);
{
  let seen = null;
  const wrapped = fetchWithoutSecretBearer("sb_secret_example", async (_input, init) => {
    seen = new Headers(init.headers);
    return new Response(null, { status: 204 });
  });
  await wrapped("https://example.test", { headers: { Authorization: "Bearer sb_secret_example", apikey: "sb_secret_example" } });
  assert.equal(seen.get("authorization"), null);
  assert.equal(seen.get("apikey"), "sb_secret_example");
}

const sql = readFileSync(new URL("../supabase/phase5-post-media-delete.sql", import.meta.url), "utf8");
const rollback = readFileSync(new URL("../supabase/phase5-post-media-delete-rollback.sql", import.meta.url), "utf8");
assert.match(sql, /delete_post/);
assert.match(sql, /is_admin\(\)/);
assert.match(sql, /auth\.uid\(\)/);
assert.match(sql, /post_deletion_log/);
assert.match(sql, /post_media_cleanup/);
assert.match(sql, /post-media/);
assert.match(sql, /5242880/);
assert.match(sql, /can_stage_media_path/);
assert.match(sql, /can_delete_media_path/);
assert.match(sql, /claim_media_cleanup/);
assert.match(sql, /complete_media_cleanup/);
assert.match(sql, /media_pending/);
assert.match(sql, /posts_block_pending_media/);
assert.match(sql, /revisions_keep_media_body/);
assert.equal(SERVICE_ROLE_ENV, "SUPABASE_SERVICE_ROLE_KEY");
assert.doesNotMatch(sql, /create policy post_media_select_allowed/);
assert.match(sql, /media_change_allowed/);
assert.doesNotMatch(sql, /delete from storage\.objects/);
const rollbackPolicy = rollback.indexOf("drop policy if exists post_media_insert_owner");
const rollbackFn = rollback.indexOf("drop function if exists public.can_read_media_path");
assert.ok(rollbackPolicy !== -1 && rollbackFn !== -1 && rollbackPolicy < rollbackFn);
assert.match(sql, /grant execute on function public\.complete_media_cleanup\(text\[\]\) to service_role/);
assert.doesNotMatch(sql, /VITE_SUPABASE_SERVICE_ROLE_KEY/);
assert.doesNotMatch(sql, /delete from public\.posts where review_status/);
assert.match(rollback, /post_media/);
assert.doesNotMatch(rollback, /delete from public\.posts/);
assert.doesNotMatch(rollback, /delete from storage\.objects/);
const cleanup = readFileSync(new URL("./mediaCleanup.js", import.meta.url), "utf8");
assert.match(cleanup, /\.remove\(paths\)/);
assert.match(cleanup, /claim_media_cleanup/);
assert.match(cleanup, /complete_media_cleanup/);
assert.match(cleanup, /createSignedUrls\([\s\S]*SIGNED_SECONDS\)/);
assert.doesNotMatch(readFileSync(new URL("../src/lib/postMedia.js", import.meta.url), "utf8"), /createSignedUrls/);
assert.doesNotMatch(cleanup, /VITE_SUPABASE_SERVICE_ROLE_KEY/);

console.log("phase5 media rules ok");
