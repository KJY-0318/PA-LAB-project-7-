import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const sql = readFileSync(new URL("../../supabase/phase8-rich-doc.sql", import.meta.url), "utf8");
const rollback = readFileSync(new URL("../../supabase/phase8-rich-doc-rollback.sql", import.meta.url), "utf8");
const commit = sql.slice(sql.indexOf("function public.commit_rich_post"), sql.indexOf("function public.revisions_apply_documents"));

assert.match(commit, /rich_doc_value\(p_payload->'content_doc'\)/);
assert.match(commit, /assert_doc_media/);
assert.match(commit, /post_form_body\(p_payload\)/);
assert.match(commit, /lock_post_author_edits/);
assert.match(commit, /media_pending = false/);
assert.match(commit, /set published = true/);
assert.match(commit, /jsonb_typeof\(p_media\) is distinct from 'array'/);
assert.match(commit, /v_id = any \(v_keep\)/);
assert.match(commit, /doc_id = any \(v_keep\)/);
assert.match(commit, /검토대기', '수정 요청'/);
assert.match(commit, /returning edit_version, review_status into v_next, v_status/);
assert.match(commit, /when v_post.review_status = '승인' then '승인'/);
assert.ok(commit.indexOf("rich_doc_value") < commit.indexOf("delete from public.post_media"));
assert.ok(commit.indexOf("media_pending = false") < commit.indexOf("set published = true"));
assert.match(sql, /function public.revisions_apply_documents/);
assert.match(sql, /post_revisions_z_apply_documents/);
assert.match(sql, /post_revisions_a_prepare_documents/);
assert.match(sql, /remap_rich_doc/);
assert.match(sql, /p_map \? v_id/);
assert.doesNotMatch(sql, /replace\(v_text/);
assert.match(sql, /foreign_media/);
assert.match(sql, /use_commit/);
assert.match(sql, /m.published/);
assert.doesNotMatch(rollback, /drop column/);
assert.match(rollback, /drop trigger if exists post_revisions_z_apply_documents/);
assert.match(rollback, /drop trigger if exists posts_a_clear_stale_rich_docs/);
assert.doesNotMatch(rollback, /create or replace function public\.set_post_media/);

assert.match(sql, /function public\.posts_clear_stale_rich_docs/);
assert.match(sql, /posts_a_clear_stale_rich_docs/);
assert.match(sql, /new\.content is distinct from old\.content and new\.content_doc is not distinct from old\.content_doc/);
assert.match(sql, /v_media_listed := \(new\.body \? 'media'\) and jsonb_typeof\(new\.body->'media'\) = 'array'/);
assert.match(sql, /if not v_media_listed then/);
assert.match(sql, /if not \(new\.body \? 'media'\) or jsonb_typeof\(new\.body->'media'\) is distinct from 'array'/);
assert.match(sql, /jsonb_typeof\(v_attrs->'mediaId'\) is distinct from 'string'/);
assert.match(sql, /v_id is null or v_id !~\*/);
assert.match(sql, /function public\.set_post_media/);
assert.match(sql, /v_keep := v_keep\s*\|\| public\.doc_media_ids\(v_post\.content_doc\)/);

function prepareRevisionMedia(body, docIds) {
  const listed = Object.prototype.hasOwnProperty.call(body, "media") && Array.isArray(body.media);
  if (!listed) {
    const next = { ...body };
    delete next.media;
    return { body: next, applyMedia: false };
  }
  const media = [...body.media];
  for (const id of docIds) {
    if (!media.some((item) => item.id === id)) media.push({ id, caption: "" });
  }
  return { body: { ...body, media }, applyMedia: true };
}

function publishedAfterApply(published, prepared) {
  if (!prepared.applyMedia) return published;
  const keep = new Set(prepared.body.media.map((item) => item.id));
  return published.filter((id) => keep.has(id));
}

assert.deepEqual(publishedAfterApply(["a", "b"], prepareRevisionMedia({ title: "x" }, [])), ["a", "b"]);
assert.deepEqual(publishedAfterApply(["a", "b"], prepareRevisionMedia({ media: [] }, [])), []);
assert.deepEqual(publishedAfterApply(["a", "b"], prepareRevisionMedia({ media: [{ id: "a" }] }, [])), ["a"]);
assert.deepEqual(publishedAfterApply(["a", "b"], prepareRevisionMedia({ media: [] }, ["b"])), ["b"]);
assert.equal(prepareRevisionMedia({ media: "bad" }, []).applyMedia, false);

function nextDocAfterTextSave({ oldText, newText, oldDoc, newDoc }) {
  const sameDoc = JSON.stringify(oldDoc) === JSON.stringify(newDoc);
  if (newText !== oldText && sameDoc) return null;
  return newDoc;
}

assert.equal(nextDocAfterTextSave({ oldText: "이전", newText: "이후", oldDoc: { v: 1 }, newDoc: { v: 1 } }), null);
assert.deepEqual(nextDocAfterTextSave({ oldText: "같음", newText: "같음", oldDoc: { v: 1 }, newDoc: { v: 1 } }), { v: 1 });
assert.deepEqual(nextDocAfterTextSave({ oldText: "이전", newText: "이후", oldDoc: { v: 1 }, newDoc: { v: 2 } }), { v: 2 });

function liveIdsAfterSet(live, galleryIds, docIds) {
  const keep = new Set([...galleryIds, ...docIds]);
  return live.filter((id) => keep.has(id));
}

assert.deepEqual(liveIdsAfterSet(["gallery", "inline", "removed"], ["gallery"], ["inline"]), ["gallery", "inline"]);
assert.deepEqual(liveIdsAfterSet(["gallery", "removed"], ["gallery"], []), ["gallery"]);

console.log("rich sql tests passed");
