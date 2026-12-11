import assert from "node:assert/strict";
import { callbackLandingPath, inspectAuthCallback, sanitizeAuthError } from "./oauthCallback.js";

const implicit = inspectAuthCallback(
  "https://kjykyjky.vercel.app/#access_token=eyJhbGciOiJub25lIn0.eyJzdWIiOiIxIn0.sig&refresh_token=refresh-secret&expires_in=3600&token_type=bearer&type=signup"
);
assert.equal(implicit.flow, "implicit");
assert.equal(implicit.error, "");
assert.equal(JSON.stringify(implicit).includes("eyJ"), false);
assert.equal(JSON.stringify(implicit).includes("refresh-secret"), false);

const route = inspectAuthCallback("https://kjykyjky.vercel.app/#/login");
assert.equal(route.flow, null);
assert.equal(route.error, "");

const adminRoute = inspectAuthCallback("https://kjykyjky.vercel.app/#/admin");
assert.equal(adminRoute.flow, null);

const pkce = inspectAuthCallback("https://kjykyjky.vercel.app/?code=pkce-code-value#/login");
assert.equal(pkce.flow, "pkce");
assert.equal(JSON.stringify(pkce).includes("pkce-code-value"), false);

const denied = inspectAuthCallback(
  "https://kjykyjky.vercel.app/#error=access_denied&error_description=%EA%B0%80%EC%B2%9C%EB%8C%80%ED%95%99%EA%B5%90+Google+%ED%95%99%EA%B5%90+%EA%B3%84%EC%A0%95%EB%A7%8C+%ED%9A%8C%EC%9B%90%EC%9C%BC%EB%A1%9C+%EC%82%AC%EC%9A%A9%ED%95%A0+%EC%88%98+%EC%9E%88%EC%8A%B5%EB%8B%88%EB%8B%A4."
);
assert.equal(denied.flow, "implicit");
assert.equal(denied.error.includes("가천대학교"), true);
assert.equal(denied.error.includes("access_token"), false);

const leaked = sanitizeAuthError("login failed access_token=eyJhbGciOiJub25lIn0.eyJzdWIiOiIxIn0.sig refresh_token=secret");
assert.equal(leaked.includes("eyJ"), false);
assert.equal(leaked.includes("secret"), false);
assert.equal(leaked.includes("가") || leaked.includes("로그인"), true);

assert.equal(callbackLandingPath(true), "/#/login");
assert.equal(callbackLandingPath(false), "/#/");

console.log("oauth callback tests passed");
