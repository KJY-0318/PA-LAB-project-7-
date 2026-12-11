const TOKEN_PATTERNS = [
  /eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g,
  /access_token=[^&\s#]+/gi,
  /refresh_token=[^&\s#]+/gi,
  /provider_token=[^&\s#]+/gi,
  /code=[^&\s#]+/gi,
  /bearer\s+[A-Za-z0-9._-]+/gi,
];

export function sanitizeAuthError(message) {
  let msg = String(message || "").replace(/\+/g, " ").trim();
  try {
    msg = decodeURIComponent(msg);
  } catch {
    /* 이미 디코드된 문구 */
  }
  for (const pattern of TOKEN_PATTERNS) {
    pattern.lastIndex = 0;
    msg = msg.replace(pattern, "");
  }
  msg = msg.replace(/\s+/g, " ").trim();
  if (!msg) return "로그인에 실패했습니다. 다시 시도해 주세요.";
  if (/[가-힣]/.test(msg)) return msg.slice(0, 300);
  if (/access_denied/i.test(msg)) return "로그인이 취소되었거나 거부되었습니다. 가천대학교 Google 계정인지 확인해 주세요.";
  if (/server_error|unexpected_failure/i.test(msg)) return "인증 서버에서 로그인을 완료하지 못했습니다. 잠시 후 다시 시도해 주세요.";
  if (/code verifier|pkce|both auth code and code verifier/i.test(msg)) return "로그인 확인값이 만료되었습니다. 같은 브라우저에서 다시 시도해 주세요.";
  if (/invalid login credentials/i.test(msg)) return "아이디 또는 비밀번호가 올바르지 않습니다.";
  if (/email not confirmed/i.test(msg)) return "이메일 인증이 끝나지 않았습니다.";
  if (/user already registered/i.test(msg)) return "이미 등록된 계정입니다. 다시 로그인해 주세요.";
  if (/error getting user email/i.test(msg)) return "Google에서 이메일 주소를 받지 못했습니다. 학교 계정을 선택해 주세요.";
  if (/anonymous/i.test(msg) && /disabled|not enabled/i.test(msg)) return "게스트 로그인이 아직 활성화되지 않았습니다. Supabase Authentication에서 Anonymous Sign-in을 켜 주세요.";
  if (/no session defined in url|invalid jwt|jwt|malformed/i.test(msg)) return "로그인 응답을 확인하지 못했습니다. 다시 시도해 주세요.";
  return "로그인에 실패했습니다. 다시 시도해 주세요.";
}

function hashBody(href) {
  const hashIndex = href.indexOf("#");
  if (hashIndex < 0) return "";
  return href.slice(hashIndex + 1);
}

export function inspectAuthCallback(href) {
  let url;
  try {
    url = new URL(href);
  } catch {
    return { flow: null, error: "" };
  }
  const search = url.searchParams;
  const hash = hashBody(href);
  const hashIsRoute = hash.startsWith("/") || hash.startsWith("!");
  const hashQuery = new URLSearchParams(hashIsRoute ? hash.split("?")[1] || "" : hash);
  const implicit =
    search.has("access_token") ||
    (!hashIsRoute && (hash.includes("access_token=") || hash.includes("refresh_token=") || hash.includes("provider_token=")));
  const pkce = search.has("code");
  const rawError =
    search.get("error_description") ||
    search.get("error") ||
    hashQuery.get("error_description") ||
    hashQuery.get("error") ||
    "";
  let flow = null;
  if (implicit) flow = "implicit";
  else if (pkce) flow = "pkce";
  else if (rawError && !hashIsRoute) flow = "implicit";
  return {
    flow,
    error: rawError ? sanitizeAuthError(rawError) : "",
  };
}

export function callbackLandingPath(failed) {
  return failed ? "/#/login" : "/#/";
}
