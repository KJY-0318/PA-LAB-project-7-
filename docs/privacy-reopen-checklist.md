# 재오픈 전 확인

2026-12-19 국외 이전 별도 동의 적용

- 현재 유효한 버전은 ai-v4다. AI 활용을 선택한 뒤 국외 이전 체크박스에 별도 동의한 경우에만 요약을 전송한다. 이전 내역은 소급 처리하지 않는다. 신청과 파기 절차는 [운영 절차](./privacy-lifecycle.md)를 따른다.
- 아래는 이전 단계 기록이다. 이미 실행한 SQL을 반복 실행하지 않는다.

2026-12-19 AI 자동 요약 재개

- ai-consent-v3.sql 적용 후 기존 앱의 ai-v2 저장은 허용하되 실제 전송은 ai-v3에만 허용한다. 작성자의 최근 동의 기록과 글 상태를 전송 직전 및 저장 직전에 확인한다. 기존 동의 이력은 변경하지 않는다.
- 기존 글은 작성자가 수정 화면에서 새 동의를 선택해 저장해야 한다. 이전 임시저장본의 동의는 복원하지 않는다. 운영 프로젝트에서만 OPENAI_TRANSFER_ENABLED를 true로 지정했다. 이전 버전으로 되돌릴 때는 전송 설정을 비활성화하고 새로 배포한다.

2026-12-19 최초 운영 확인 결과

- post_previews의 SELECT를 PUBLIC, anon, authenticated에서 회수했다. 적용 직후 anon과 authenticated 모두 읽기 불가, public_posts는 anon 읽기 불가, authenticated 읽기 가능으로 확인했다. public_posts는 승인, 공개 동의, can_read_campus_content()를 검사한다. post-media는 비공개였다.
- AI 동의 버전은 post_consent_events.consent_version에서 확인한다. ai-consent-v2.sql과 account-withdrawal.sql을 롤백으로 검증한 뒤 운영에 적용했다. 아래 SQL은 재실행하지 않는다. 적용 후 신청 테이블과 ai-v2 활성화, anon의 두 뷰 및 신청 목록 접근 차단, 인증 사용자의 학내 뷰 조회 권한을 확인했다.
- 이전 배포는 ai-v1-draft를 보내므로 ai-v2 SQL과 새 클라이언트를 점검 시간에 함께 교체한다. 격리된 환경에서 등록·수정·철회와 사진 권한을 먼저 검증한다. 배포 실패 시 차단을 유지하고 동의 검사 함수와 클라이언트의 버전을 함께 복구한다. 구버전 외부 전송은 새 환경 변수만으로 차단되지 않을 수 있다.

## 운영자가 확정할 값

`src/config/privacyOperator.js`의 공개 값은 운영자가 변경 시 다시 확인합니다.

- controller: 가천대학교 행정학과 P-실무프로젝트 7조
- contact: 문의 방법
- retention: 계정, 글, 사진, 댓글, 동의 기록, 백업의 보관 기간
- transferCountry: Google, Supabase, Vercel, OpenAI의 처리 국가
- effectiveDate: 처리방침 시행일

로그인 처리의 법적 근거도 운영자 확인이 필요합니다. 로그인 버튼만으로 동의 기록을 만들지 않습니다.

## 최초 적용 순서 기록

1. `supabase/privacy-readonly-check.sql`로 grants, 뷰, RLS, RPC, post-media 공개 여부를 읽기만 합니다.
2. `post_previews`의 SELECT 권한을 회수했습니다. `post-previews.sql`은 다시 실행하지 않습니다.
3. 동의 함수가 확인되면 `supabase/ai-consent-v2.sql`을 적용합니다. 기존 이력은 소급 변경하지 않습니다.
4. `supabase/account-withdrawal.sql`을 적용합니다. 이 SQL은 계정을 삭제하지 않습니다.
5. 그다음 프론트와 서버를 배포합니다. `OPENAI_TRANSFER_ENABLED`는 운영 설정과 새 동의가 확인될 때까지 켜지 않습니다.
6. 비로그인, 학교 밖 계정, 학내 회원, 작성자, 관리자로 열람과 사진 발급을 확인합니다.

## 탈퇴 신청 처리

자동 삭제는 구현하지 않았습니다. `profiles`는 `auth.users` 삭제 시 연쇄 삭제되고, `posts.submitted_by`와 댓글, Storage 파일의 보존 정책이 확정되지 않았습니다.

운영자 처리 순서 초안입니다. 정책이 확정되기 전에는 실행하지 않습니다.

1. 관리자 화면의 접수 목록에서 신청을 확인합니다.
2. 신청자가 마지막 관리자이면 인계 전까지 보류합니다.
3. 본인 글, 사진, 댓글, 동의 기록, Storage 파일을 정책에 따라 처리합니다. 다른 사람 글의 답글은 연쇄 삭제하지 않습니다.
4. 계정 삭제는 위 확인이 끝난 뒤에만 합니다.
5. 실패하면 상태를 완료로 바꾸지 않고 같은 신청을 다시 처리합니다.
6. 운영자만 접수번호로 account_withdrawal_requests의 user_id를 대조한다. 접수 및 처리중 상태에서는 참조 무결성 제약으로 회원 삭제가 차단된다. 완료 처리는 다른 참조와 Storage 정리 후 별도 승인된 최종 계정 처리와 함께 설계해야 한다. 완료 상태에서 참조 계정 삭제 시 신청 기록의 user_id는 null이 된다. 자동 탈퇴와 상태 전환 UI는 제공되지 않는다.

## 복구

문제가 있으면 프론트를 이전 배포로 되돌리더라도 `post_previews` 조회 권한과 `OPENAI_TRANSFER_ENABLED`는 다시 열지 않습니다. 익명 열람과 외부 AI 전송은 닫힌 상태를 유지합니다.
