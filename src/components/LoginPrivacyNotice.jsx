import { Link } from "react-router-dom";

export function LoginPrivacyNotice() {
  return (
    <div className="mt-4 text-left text-sm leading-[1.65] text-slate-600">
      <p>가천대학교 구성원 확인과 계정 관리를 위해 Google 계정의 학교 이메일, 계정 식별자, 표시 이름을 처리합니다. 이 정보는 로그인할 때 처리되며, 글 등록 동의와는 별개입니다.</p>
      <p className="mt-1">탈퇴 처리 완료일과 프로젝트 종료일 중 먼저 오는 날까지 보관합니다. 로그인하지 않으면 글 열람·등록, 댓글, 북마크 확인이 제한됩니다.</p>
      <p className="mt-1">로그인과 서비스 제공 과정에서 Google과 Vercel의 해외 서버를 이용할 수 있습니다. AI 요약을 위한 국외 이전은 글별로 따로 선택합니다.</p>
      <Link to="/privacy" className="mt-1 inline-block text-[#0D2B55] underline">개인정보 처리방침 및 국외 이전 안내</Link>
    </div>
  );
}
