# 행정학과 경험정보 통합 플랫폼 (PA-LAB 7조)

가천대학교 행정학과 P-실무프로젝트 프로토타입입니다. 기존 LocalStorage 데이터·라우트·네이비 디자인을 유지하면서 경험 세부 유형, 조회수, 좋아요, 북마크, 마이페이지, 정렬, 운영현황을 추가했습니다.

## 실행 (localhost)

```bash
npm install
npm run dev
```

브라우저에서 http://localhost:5173 을 엽니다.

배포용 빌드:

```bash
npm run build
npm run preview
```

이전 단일 파일 번들은 `archive/index.legacy.html`에 보관되어 있습니다. `index.html.html`을 직접 열면 예전 화면이 나오거나 깨질 수 있으니 **반드시 `npm run dev`**를 사용하세요.

관리자 초대 코드: `GACHON-PA-ADMIN`  
학교 이메일: `@gachon.ac.kr` 또는 `@gc.gachon.ac.kr`

## 저장 키 (기존 유지)

- `gachon-pa-experience-v1` 게시글
- `gachon-pa-auth-users-v1` / `gachon-pa-auth-session-v1` 계정
- `gachon-pa-engagement-v1` 조회·좋아요·북마크
- `gachon-pa-viewer-v1` 비로그인 조회 세션

`relatedCourses` 필드는 데이터에 남아 있고, 화면에서는 경험 세부 유형으로 대체했습니다.
