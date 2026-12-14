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

/** Display help only. Stored subtype values stay unchanged. */
export const SUBTYPE_HELP = {
  "공무원 시험": "공무원 시험 준비 및 합격 경험",
  "공기업 취업": "공기업 채용 준비 및 합격 경험",
  "사기업 취업": "일반 기업 채용 준비 및 합격 경험",
  "전문직 시험": "회계사, 세무사, 노무사, 변호사 등 전문 자격시험",
  "자격증 취득": "컴퓨터활용능력, 재경관리사 등 일반 자격 취득",
  "대학원 진학": "대학원 입학 준비 및 합격 경험",
  공모전: "교내외 공모전 및 경진대회 참여",
  인턴십: "직무 경험과 취업을 목적으로 한 기관·기업 근무 경험",
  현장실습: "학교 교육과정 및 학점과 연계된 실습 경험",
  교환학생: "해외 대학 교환학생 및 해외 수학 경험",
  대외활동: "서포터즈, 홍보대사, 봉사활동 등 외부 활동",
  "동아리 및 학회": "교내 동아리와 학술 활동",
  "교내 프로그램": "학교에서 운영하는 비교과 및 교육 프로그램",
};

export function subtypeHelp(type, subtype) {
  if (subtype === "기타") {
    return type === "학교생활경험" ? "위 항목에 해당하지 않는 학교생활 경험" : "위 항목에 해당하지 않는 합격 경험";
  }
  return SUBTYPE_HELP[subtype] || "";
}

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
