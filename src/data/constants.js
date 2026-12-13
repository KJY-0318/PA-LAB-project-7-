export const EXPERIENCE_TYPES = ["합격수기", "학교생활경험"];

export const CAREER_FIELDS = ["공무원", "공기업", "사기업", "전문직", "대학원 진학", "기타"];

export const PASS_SUBTYPES = [
  "공무원 시험",
  "공기업 취업",
  "사기업 취업",
  "전문직 시험",
  "자격증 취득",
  "대학원 진학",
  "기타",
];

export const CAMPUS_SUBTYPES = [
  "공모전",
  "인턴십",
  "현장실습",
  "교환학생",
  "대외활동",
  "동아리 및 학회",
  "교내 프로그램",
  "기타",
];

export const ALL_SUBTYPES = [...new Set([...PASS_SUBTYPES, ...CAMPUS_SUBTYPES])];

export const PERIODS = ["3개월 미만", "3~6개월", "6개월~1년", "1~2년", "2년 이상", "해당 없음"];

export const YEARS = ["2026", "2025"];

export const VISIBILITY = ["실명 공개", "진로 분야 중심 공개", "완전 익명"];

/** UI labels. Stored values stay VISIBILITY for DB compatibility. */
export const VISIBILITY_OPTIONS = [
  { value: "실명 공개", label: "입력한 이름으로 공개" },
  { value: "진로 분야 중심 공개", label: "진로 분야만 공개" },
  { value: "완전 익명", label: "완전 익명으로 공개" },
];

export const REVIEW_STATUSES = ["검토대기", "수정 요청", "승인", "반려", "비공개"];

export const REPORT_TYPES = ["오류 신고", "개인정보 노출", "허위 정보", "수정 요청"];

export const REPORT_STATUSES = ["미처리", "처리완료"];

export const TAG_PRESETS = ["공무원", "공기업", "NCS", "자격증", "행정학", "현장실습", "공모전", "교환학생", "인턴십"];

export const SCHOOL_DOMAINS = ["gachon.ac.kr", "gc.gachon.ac.kr"];

export const KEYS = {
  store: "gachon-pa-experience-v2",
  engagement: "gachon-pa-engagement-v1",
  viewer: "gachon-pa-viewer-v1",
};

export const SORTS = [
  { id: "relevance", label: "관련도순" },
  { id: "latest", label: "최신순" },
  { id: "oldest", label: "오래된순" },
  { id: "views", label: "조회수 높은순" },
  { id: "likes", label: "좋아요 많은순" },
];

export const CAREER_TO_PASS_SUBTYPE = {
  공무원: "공무원 시험",
  공기업: "공기업 취업",
  사기업: "사기업 취업",
  전문직: "전문직 시험",
  자격증: "자격증 취득",
  "대학원 진학": "대학원 진학",
  기타: "기타",
};
