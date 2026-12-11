# 행정학과 경험정보 통합 플랫폼 (PA-LAB 7조)

가천대학교 행정학과 P-실무프로젝트입니다. 공개 승인 글은 Supabase에서 불러오고, 관리자는 Authentication + `profiles.role = admin`으로만 로그인합니다.

## 실행

```bash
npm install
npm run dev
```

```bash
npm run build
```

로컬은 `.env.example`을 복사해 `.env.local`을 만들고 `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`만 넣습니다. Secret Key와 service_role 키는 넣지 않습니다.

### Vercel

- Framework Preset: `Vite`
- Build Command: `npm run build`
- Output Directory: `dist`
- Install Command: `npm install`
- Production Branch: `main`
- Environment Variables: `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `OPENAI_API_KEY`, `OPENAI_MODEL`

관리자 계정은 Supabase Authentication에서 만들고, SQL Editor에서 `profiles.role = 'admin'`만 지정합니다. 웹에서 관리자 회원가입·초대 코드는 사용하지 않습니다.
