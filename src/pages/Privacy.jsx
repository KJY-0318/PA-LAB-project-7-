import { Link } from "react-router-dom";
import { PRIVACY_OPERATOR, missingPrivacyFields } from "../config/privacyOperator";

function Item({ title, children }) {
  return (
    <section className="mt-6">
      <h2 className="text-lg font-semibold text-navy-900">{title}</h2>
      <div className="mt-2 space-y-2 text-base leading-[1.7] text-slate-700">{children}</div>
    </section>
  );
}

export function PrivacyPage() {
  const missing = missingPrivacyFields();
  return (
    <article className="mx-auto max-w-3xl px-4 py-8">
      <h1 className="text-2xl font-bold text-navy-950">개인정보 처리방침</h1>
      <p className="mt-3 text-base leading-[1.7] text-slate-700">
        잇고는 가천대학교 행정학과 수업 과제로 만든 구성원용 경험정보 서비스입니다. 학교의 공식 운영 서비스가 아닙니다.
      </p>
      {missing.length ? (
        <p className="mt-3 text-sm leading-[1.65] text-slate-600">운영 책임자, 문의처, 보관 기간, 이전 국가, 시행일은 운영자가 확정한 뒤 이 안내에 반영합니다.</p>
      ) : null}

      <Item title="처리 목적">
        <p>학교 구성원 확인, 계정 관리, 경험정보 등록·검토·열람, 댓글, 신고 처리, 그리고 선택 동의한 경우의 요약·태그 생성에 사용합니다.</p>
      </Item>

      <Item title="수집 항목">
        <p>로그인할 때 Google 계정의 학교 이메일, 계정 식별자, 표시 이름을 처리합니다. 이 항목은 구성원 확인과 계정 관리에 필요합니다.</p>
        <p>글을 등록할 때는 제목, 본문, 경험 유형, 진로 또는 활동 분야, 준비기간, 공개 동의, AI 동의, 작성자 공개 선택을 저장합니다. 공개 동의와 AI 동의, 작성자 이름 공개는 글 등록 화면에서 따로 선택합니다. 로그인만으로 이 동의가 기록되지는 않습니다.</p>
        <p>댓글, 신고 내용, 첨부 사진도 해당 기능을 쓸 때 저장합니다.</p>
      </Item>

      <Item title="공개 대상">
        <p>관리자 승인과 공개 동의를 마친 글만 로그인한 학교 구성원에게 보입니다. 로그인하지 않은 사람에게는 글 목록, 본문, 태그, 사진, 댓글을 보여 주지 않습니다.</p>
        <p>작성자 이름은 작성자가 공개를 선택한 경우에만 표시됩니다. 비공개 댓글은 댓글 작성자, 해당 글의 비밀 댓글 작성자, 게시글 작성자, 관리자만 내용을 볼 수 있습니다.</p>
      </Item>

      <Item title="보유와 파기">
        <p>{PRIVACY_OPERATOR.retention || "보관 기간은 운영자가 아직 확정하지 않았습니다."}</p>
        <p>마이페이지에서 본인 글을 삭제하거나 탈퇴를 신청할 수 있습니다. 운영자가 본인 여부와 신청 내역을 확인하고 처리합니다. 처리 전에는 아래 이메일로 신청을 취소할 수 있습니다.</p>
        <p>보관 기간이 끝나면 운영자가 서비스 데이터베이스와 파일 저장소에서 해당 개인정보를 삭제합니다. 다른 사람의 답글을 유지해야 할 때에는 작성자를 식별할 수 있는 정보와 원문을 제거합니다. 백업에 남은 사본은 서비스 제공자의 백업 교체 주기에 따라 삭제됩니다.</p>
      </Item>

      <Item title="열람, 정정, 삭제, 동의 철회">
        <p>본인 글은 마이페이지에서 확인하고 수정하거나 삭제할 수 있습니다. 공개 동의와 AI 동의는 글 수정 화면에서 바꿀 수 있습니다. AI 동의를 철회하면 이후 요약과 태그는 학내 화면에 표시되지 않습니다.</p>
        <p>열람·정정·삭제·처리 정지 요청이나 로그인할 수 없는 경우에는 <a className="break-all underline" href={`mailto:${PRIVACY_OPERATOR.contact}`}>{PRIVACY_OPERATOR.contact}</a>로 문의해 주세요. 비밀번호나 인증 코드는 보내지 마세요.</p>
        {PRIVACY_OPERATOR.controller ? <p>운영 책임: {PRIVACY_OPERATOR.controller}</p> : null}
      </Item>

      <Item title="외부 서비스">
        <p>Google은 학교 계정 로그인에 사용됩니다. Supabase는 계정, 글, 댓글, 사진, 동의 기록을 저장합니다. Vercel은 웹사이트와 서버 기능을 제공합니다.</p>
        <p>작성자가 해당 글의 공개와 AI 활용에 동의하면 관리자 승인 후 또는 승인된 글을 수정할 때 OpenAI API로 요약과 검색용 태그를 자동 생성합니다. 이전 동의만 있는 글은 작성자가 수정 화면에서 다시 동의하고 저장하기 전까지 전송하지 않습니다.</p>
        <p>제목, 경험 내용, 준비 과정, 어려웠던 점, 후배에게 전하는 말이 전송됩니다. 이름이나 연락처 등 개인정보를 본문에 적지 마세요. AI 활용에 동의하지 않아도 글을 등록하고 열람할 수 있습니다.</p>
        <p>{PRIVACY_OPERATOR.transferCountry ? `국외 이전: ${PRIVACY_OPERATOR.transferCountry}` : "국외 이전 여부와 국가는 운영 설정과 계약을 확인한 뒤 안내합니다."}</p>
      </Item>

      <Item title="보호 조치">
        <p>글과 사진은 로그인한 학교 구성원 확인 뒤에만 조회합니다. 사진 주소는 열람 권한이 확인된 요청에만 발급되며, 발급된 주소는 일정 시간 뒤 만료됩니다. 로그아웃만으로 이미 발급된 주소가 바로 사라지지는 않습니다.</p>
      </Item>

      <Item title="브라우저에 남는 정보">
        <p>로그인 상태, 북마크, 임시저장 글은 이 브라우저에 저장될 수 있습니다. 북마크와 임시저장은 로그아웃해도 자동으로 지우지 않습니다.</p>
      </Item>

      <Item title="시행일">
        <p>{PRIVACY_OPERATOR.effectiveDate || "시행일은 운영자가 확정한 뒤 표시합니다."}</p>
      </Item>

      <p className="mt-8">
        <Link to="/" className="text-sm text-accent-600">메인으로</Link>
      </p>
    </article>
  );
}
