# 행정학과 경험정보 통합 플랫폼 (PA-LAB 7조)

가천대학교 행정학과 P-실무프로젝트 프로토타입입니다. 기존 LocalStorage 데이터·라우트·네이비 디자인을 유지하면서 경험 세부 유형, 조회수, 좋아요, 북마크, 마이페이지, 정렬, 운영현황을 추가했습니다.

## 실행

개발 서버:

```bash
npm install
npm run dev
```

Vercel 배포용 빌드 결과물은 `dist/` 입니다.

```bash
npm run build
```

서버 없이 한 장짜리 HTML이 필요하면 빌드 후 추가로:

```bash
npm run pack
```

`site/index.html` 또는 `index.html.html`이 만들어집니다.

로컬 연동은 `.env.example`을 복사해 `.env.local`을 만들고 `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`만 넣습니다. Secret Key와 service_role 키는 넣지 않습니다.

### Vercel

- Framework Preset: `Vite`
- Build Command: `npm run build`
- Output Directory: `dist`
- Install Command: `npm install`
- Production Branch: `main`
- Environment Variables: `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`

관리자 초대 코드: `GACHON-PA-ADMIN`  
학교 이메일: `@gachon.ac.kr` 또는 `@gc.gachon.ac.kr`

## 저장 키 (기존 유지)

- `gachon-pa-experience-v1` 게시글
- `gachon-pa-auth-users-v1` / `gachon-pa-auth-session-v1` 계정
- `gachon-pa-engagement-v1` 조회·좋아요·북마크
- `gachon-pa-viewer-v1` 비로그인 조회 세션

`relatedCourses` 필드는 데이터에 남아 있고, 화면에서는 경험 세부 유형으로 대체했습니다.
