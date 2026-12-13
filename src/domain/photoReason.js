import { mediaKey } from "./richDoc.js";

const USER_LABEL = {
  loading: "사진을 불러오는 중입니다.",
  catalog: "사진을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.",
  mismatch: "사진을 표시할 수 없습니다. 다시 불러오기를 눌러 주세요.",
  sign: "사진을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.",
  missing: "사진 파일을 찾지 못했습니다. 다시 불러오기를 눌러 주세요.",
  request: "사진을 불러오지 못했습니다. 다시 시도해 주세요.",
  forbidden: "이 사진을 볼 수 있는 권한이 없습니다.",
  empty: "사진을 표시할 수 없습니다.",
};

const DEV_LABEL = {
  loading: "사진을 불러오는 중입니다.",
  catalog: "사진 목록 조회에 실패했습니다.",
  mismatch: "문서의 사진 ID와 저장된 사진 목록이 일치하지 않습니다.",
  sign: "사진 주소 발급에 실패했습니다.",
  missing: "저장소에서 사진 파일을 찾지 못했습니다.",
  request: "사진 파일 요청에 실패했습니다.",
  forbidden: "사진에 접근할 권한이 없습니다.",
  empty: "연결된 사진이 없습니다.",
};

export function photoPlaceholder(reason, { dev = false } = {}) {
  if (reason === "loading") return USER_LABEL.loading;
  if (dev && DEV_LABEL[reason]) return DEV_LABEL[reason];
  return USER_LABEL[reason] || USER_LABEL.empty;
}

export function catalogHttpReason(httpStatus, code, message) {
  if (code === "forbidden" || httpStatus === 401 || httpStatus === 403) return "forbidden";
  if (code === "file_missing" || /저장소에서 사진 파일/.test(message || "")) return "missing";
  if (code === "sign" || code === "sign_failed" || /주소/.test(message || "")) return "sign";
  if (code === "missing_server_storage" || httpStatus === 500) return "catalog";
  return "catalog";
}

export function classifyPhotoNode({ status, reason, file, photos, mediaId, imgFailed }) {
  if (imgFailed) return "request";
  if (status === "loading" || reason === "loading") return "loading";
  if (file?.url) return "";
  if (status === "error" || reason === "catalog" || reason === "forbidden" || reason === "sign") {
    return reason === "forbidden" || reason === "sign" ? reason : "catalog";
  }
  const wanted = mediaKey(mediaId);
  const rows = photos || [];
  const row = rows.find((item) => mediaKey(item.id || item.mediaId) === wanted);
  if (row && !row.url) return "sign";
  if (wanted && rows.length && !row) return "mismatch";
  if (wanted && !rows.length) return "mismatch";
  return "empty";
}
