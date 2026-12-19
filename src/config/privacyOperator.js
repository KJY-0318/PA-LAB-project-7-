/** 운영자가 확정한 값만 채웁니다. 비어 있으면 화면에 임의 값을 넣지 않습니다. */
export const PRIVACY_OPERATOR = {
  controller: "가천대학교 행정학과 P-실무프로젝트 7조",
  officer: "김제윤",
  contact: "kjyoon0318@naver.com",
  retention: "계정 정보, 게시글, 사진, 댓글, 신고 및 동의 기록은 탈퇴 처리 완료일과 프로젝트 운영 종료일 중 먼저 오는 날까지 보관합니다. 그 전에 처리 목적이 끝난 정보는 지체 없이 삭제합니다.",
  transferCountry: "Supabase의 주 데이터베이스는 대한민국 서울에 있습니다. 페이지 접속과 사진 주소 발급 등 서버 기능을 이용할 때 접속 정보와 요청 처리에 필요한 정보가 Vercel의 미국 서버 등에서 처리될 수 있습니다. Google 로그인 정보는 Google의 전 세계 서버에서 처리될 수 있습니다.",
  effectiveDate: "2026년 12월 19일",
};

export function missingPrivacyFields(values = PRIVACY_OPERATOR) {
  return Object.entries(values)
    .filter(([, value]) => !String(value || "").trim())
    .map(([key]) => key);
}
