export const MAX_PHOTOS = 10;
export const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
export const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

export function sniffImageMime(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (
    b.length >= 12 &&
    b[0] === 0x52 &&
    b[1] === 0x49 &&
    b[2] === 0x46 &&
    b[3] === 0x46 &&
    b[8] === 0x57 &&
    b[9] === 0x45 &&
    b[10] === 0x42 &&
    b[11] === 0x50
  ) {
    return "image/webp";
  }
  return "";
}

export function photoAcceptError({ mime, size, count }) {
  if (count > MAX_PHOTOS) return `사진은 게시글당 ${MAX_PHOTOS}장까지 첨부할 수 있습니다.`;
  if (!ALLOWED_IMAGE_TYPES.includes(mime)) return "JPG, PNG, WebP 이미지만 첨부할 수 있습니다.";
  if (!Number.isFinite(size) || size <= 0 || size > MAX_PHOTO_BYTES) return "사진 한 장은 5MB 이하여야 합니다.";
  return "";
}

export function mediaRevisionId(revision) {
  if (!revision?.id) return null;
  if (revision.status === "검토대기" || revision.status === "수정 요청") return revision.id;
  return null;
}

export function resubmitSteps({ bodySaved, formDirty, photosTouched, pendingCleanup }) {
  const saveBody = !bodySaved || Boolean(formDirty);
  const syncPhotos = Boolean(photosTouched);
  const retryCleanup = !syncPhotos && Array.isArray(pendingCleanup) && pendingCleanup.length > 0;
  return { saveBody, syncPhotos, retryCleanup };
}

export function canDeletePost({ userId, isAdmin, ownerId }) {
  if (!userId) return false;
  if (isAdmin) return true;
  return Boolean(ownerId) && userId === ownerId;
}

export function visibleMedia({ isAdmin, isOwner, postPublic, items }) {
  return (items || []).filter((item) => {
    if (item.published && !item.revisionId && postPublic) return true;
    if (isAdmin || isOwner) return true;
    return false;
  });
}
