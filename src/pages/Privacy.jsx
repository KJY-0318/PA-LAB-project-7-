import { Link } from "react-router-dom";
import { AiTransferNotice } from "../components/AiTransferNotice";
import { PRIVACY_OPERATOR, missingPrivacyFields } from "../config/privacyOperator";

function Item({ title, children }) {
  return (
    <section className="mt-6">
      <h2 className="text-lg font-semibold text-navy-900">{title}</h2>
      <div className="mt-2 space-y-2 text-base leading-[1.7] text-slate-700">{children}</div>
    </section>
  );
}

export function PrivacyPage({ embedded = false }) {
  const missing = missingPrivacyFields();
  return (
    <article className={embedded ? "" : "mx-auto max-w-3xl px-4 py-8"}>
      {!embedded && <h1 className="text-2xl font-bold text-navy-950">개인정보 처리방침</h1>}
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
        <p>로그인할 때 Google 계정의 학교 이메일, 계정 식별자, 표시 이름을 처리합니다. 이 항목은 구성원 확인과 계정 관리에 필요합니다. 학교 계정 인증 후 동의 이력을 확인합니다. 최초 동의 시 계정 식별자, 안내문 버전, 동의 시각을 저장하며 같은 버전에는 다시 동의를 요청하지 않습니다.</p>
        <p>글을 등록할 때는 제목, 본문, 경험 유형, 진로 또는 활동 분야, 준비기간, 공개 동의, AI 동의, 작성자 공개 선택을 저장합니다. 공개 동의와 AI 동의, 작성자 이름 공개는 글 등록 화면에서 따로 선택합니다. 로그인만으로 이 동의가 기록되지는 않습니다.</p>
        <p>댓글, 신고 내용, 첨부 사진도 해당 기능을 쓸 때 저장합니다. AI 국외 이전 선택은 글별로 동의 문구 버전, 선택 시점, 작성자 식별자와 함께 기록합니다. 문의를 보내면 회신 주소와 처리에 필요한 요청 내용을 확인합니다.</p>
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

      <Item title="프로젝트 종료 시 파기 절차">
        <p>서비스 운영을 최종 종료할 때에는 종료일과 문의 방법을 안내하고 신규 로그인·등록과 AI 전송을 중단합니다. 수업 중 일시적으로 접속을 차단하는 시간은 운영 종료일이 아닙니다.</p>
        <p>7조는 게시글과 수정 이력, 사진, 댓글, 신고, 요약·태그, 계정과 동의·탈퇴 이력, 별도 보관한 사본을 점검하고 지체 없이 복구할 수 없도록 삭제합니다. 종이 자료는 분쇄합니다. 법령상 보존할 의무가 있는 항목은 별도 분리하고 기간이 끝나면 파기합니다.</p>
        <p>담당자는 외부 서비스의 삭제 처리 및 백업 만료 여부를 확인하고, 개인을 식별할 수 없는 형태로 파기 일자·방법과 확인 결과를 남깁니다. 이용 기기의 임시저장 글과 북마크는 브라우저의 사이트 데이터 삭제 기능으로 지울 수 있습니다.</p>
      </Item>

      <Item title="열람, 정정, 삭제, 동의 철회">
        <p>본인 글은 마이페이지에서 확인하고 수정하거나 삭제할 수 있습니다. 공개 동의와 AI 동의는 글 수정 화면에서 바꿀 수 있습니다. AI 동의를 철회하면 이후 요약과 태그는 학내 화면에 표시되지 않습니다.</p>
        <p>열람·정정·삭제·처리 정지 요청이나 로그인할 수 없는 경우에는 <a className="break-all underline" href={`mailto:${PRIVACY_OPERATOR.contact}`}>{PRIVACY_OPERATOR.contact}</a>로 문의해 주세요. 비밀번호나 인증 코드는 보내지 마세요.</p>
      </Item>

      <Item title="개인정보 보호책임자 및 고충 처리">
        <p>운영 주체 · {PRIVACY_OPERATOR.controller}</p>
        <p>개인정보 보호책임자 및 문의 담당 · {PRIVACY_OPERATOR.officer}</p>
        <p>접수 이메일 · <a className="break-all underline" href={`mailto:${PRIVACY_OPERATOR.contact}`}>{PRIVACY_OPERATOR.contact}</a></p>
        <p>학교 계정에서 요청 종류와 해당 글 주소 등 필요한 정보만 보내 주세요. 로그인할 수 없거나 대리인이 신청하는 경우에는 별도로 본인 또는 대리 권한 확인 방법을 안내합니다.</p>
        <p>담당자가 접수와 본인 확인을 거쳐 요청을 검토하고, 처리 결과를 이메일로 회신합니다. 지연되거나 거절되는 경우 사유와 이의 제기 방법을 안내합니다. 같은 이메일로 재검토를 요청하거나 <a href="https://www.kopico.go.kr/" target="_blank" rel="noreferrer" className="underline">개인정보분쟁조정위원회</a>에 조정을 신청할 수 있습니다. 문의 기록은 처리와 이의 검토가 끝나면 지체 없이 삭제합니다.</p>
      </Item>

      <Item title="외부 서비스">
        <p>Google은 학교 계정 로그인에 사용됩니다. Supabase는 계정, 글, 댓글, 사진, 동의 기록을 저장합니다. Vercel은 웹사이트와 서버 기능을 제공합니다.</p>
        <p>{PRIVACY_OPERATOR.transferCountry}</p>
        <p>접속 시 IP 주소, 기기·브라우저 정보와 요청 경로가 웹 제공 및 보안을 위해 Vercel에 전달됩니다. 로그인 시 Google과 Supabase 사이에서 학교 계정 인증 정보가 처리됩니다. 이 통신은 HTTPS를 사용합니다. 로그인하지 않으면 회원용 기능이 제한됩니다. AI 선택과 별개로 사이트 접속 및 인증에 필요한 처리가 이루어집니다.</p>
        <p>사업자별 처리 지역, 로그 보관과 문의 방법은 <a className="underline" href="https://policies.google.com/privacy?hl=ko" target="_blank" rel="noreferrer">Google</a>, <a className="underline" href="https://supabase.com/privacy" target="_blank" rel="noreferrer">Supabase</a>, <a className="underline" href="https://vercel.com/legal/privacy-notice" target="_blank" rel="noreferrer">Vercel</a>의 안내를 확인하세요.</p>
      </Item>

      <Item title="AI 요약을 위한 개인정보 국외 이전 (선택)">
        <p>공개에 동의한 승인 글 중 작성자가 AI 활용과 국외 이전에 각각 동의한 글만 처리합니다. 기존 글에는 새 동의를 소급하지 않습니다. 생성한 요약과 태그는 잇고에 저장하며 글이 공개된 동안 학내 회원에게 표시합니다.</p>
        <AiTransferNotice />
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

      {!embedded && <p className="mt-8">
        <Link to="/" className="text-sm text-accent-600">메인으로</Link>
      </p>}
    </article>
  );
}
