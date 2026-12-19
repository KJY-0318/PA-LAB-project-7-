export function AiTransferNotice() {
  return (
    <div className="space-y-2 break-words">
      <p>글 요약과 검색 태그를 만들기 위해 관리자 승인, 승인된 글 수정 또는 요약 재생성 시 잇고 서버에서 HTTPS로 전송합니다.</p>
      <p><strong>이전 항목</strong> · 제목, 경험 내용, 준비 과정, 어려웠던 점, 후배에게 전하는 말입니다. 이름, 계정, 사진은 별도 항목으로 보내지 않습니다. 본문에는 본인이나 타인의 개인정보를 적지 마세요.</p>
      <p><strong>수신자와 국가</strong> · 미국 Vercel, Inc.의 서버 함수에서 요청을 처리하고 OpenAI OpCo, LLC(미국)에 전송합니다. 문의는 privacy@vercel.com 또는 privacy@openai.com으로 할 수 있습니다.</p>
      <details>
        <summary className="cursor-pointer font-medium underline">OpenAI의 추가 처리 가능 국가 보기</summary>
        <p className="mt-1">API 인프라가 위치한 국가는 미국과 한국 외에 호주, 벨기에, 브라질, 캐나다, 덴마크, 프랑스, 독일, 인도, 인도네시아, 아일랜드, 이탈리아, 일본, 말레이시아, 멕시코, 네덜란드, 뉴질랜드, 노르웨이, 폴란드, 싱가포르, 남아프리카공화국, 스페인, 스웨덴, 스위스, 아랍에미리트, 영국, 핀란드입니다. 안전 검토 과정에서 필리핀 등에서도 처리될 수 있습니다. 실제 처리 위치는 요청과 제공자 설정에 따라 달라집니다.</p>
        <a className="underline" href="https://openai.com/policies/sub-processor-list/" target="_blank" rel="noreferrer">OpenAI 처리업체 및 국가 목록</a>
      </details>
      <p><strong>보유 기간</strong> · 잇고의 서버 함수는 요청 처리 중에 본문을 사용하며 별도 파일로 저장하지 않습니다. OpenAI에 응답 저장을 요청하지 않지만, 악용 방지 로그에 입력과 출력이 기본적으로 최대 30일 남을 수 있습니다. 법적 의무나 안전상 필요한 경우 기간이 연장될 수 있습니다. <a className="underline" href="https://developers.openai.com/api/docs/guides/your-data" target="_blank" rel="noreferrer">API 데이터 처리 기준</a></p>
      <p><strong>거부 및 철회</strong> · 글쓰기에서 국외 이전에 체크하지 않거나 수정 화면에서 AI 미동의를 선택해 저장하면 이후 전송을 중단합니다. 요약과 AI 태그만 제한되며 글 등록·열람은 가능합니다. 이미 전송된 정보에는 수신자의 보유 기준이 적용됩니다.</p>
    </div>
  );
}
