import test from "node:test";
import assert from "node:assert/strict";
import { handleMediaUrls } from "./mediaCleanup.js";

test("photo URL issuance uses caller permissions before signing", async (t) => {
  const env = process.env;
  process.env = { ...env, VITE_SUPABASE_URL: "https://example.invalid",
    VITE_SUPABASE_PUBLISHABLE_KEY: "test", SUPABASE_SERVICE_ROLE_KEY: "mock-service" };
  t.after(() => { process.env = env; });
  let signed = 0;
  const callers = [];
  t.mock.method(globalThis, "fetch", async (url, opts) => {
    const path = new URL(url).pathname;
    const auth = new Headers(opts.headers).get("authorization");
    if (path === "/auth/v1/user") return auth === "Bearer invalid"
      ? Response.json({ message: "invalid" }, { status: 401 }) : Response.json({ id: "tester" });
    if (path.startsWith("/rest/v1/rpc/")) {
      callers.push(auth);
      if (path.endsWith("/is_school_member")) return Response.json(auth !== "Bearer outside");
      if (auth === "Bearer denied") return Response.json({ message: "denied" }, { status: 403 });
      return Response.json([{ path: "test/photo.jpg" }]);
    }
    if (path === "/storage/v1/object/sign/post-media") {
      signed++;
      return Response.json([{ path: "test/photo.jpg", signedURL: "/object/sign/post-media/test/photo.jpg?token=fake" }]);
    }
    return new Response("", { headers: { "content-type": "image/jpeg" } });
  });
  for (const [token, status, body] of [
    ["",401], ["invalid",401], ["outside",403], ["denied",403],
    ["member",200], ["member",200,{kind:"covers",ids:["example"]}]
  ]) {
    const res = { setHeader(){}, end(payload){ this.result = JSON.parse(payload); } };
    await handleMediaUrls({ method:"POST", headers:{authorization:token ? "Bearer "+token : ""}, body:body || {postId:"example"} },res);
    assert.equal(res.statusCode,status,JSON.stringify(res.result));
    if (status === 200) assert.ok(res.result.items[0].url);
    else assert.equal(signed,0);
  }
  assert.equal(signed,2);
  assert.deepEqual(callers, ["outside","denied","denied","member","member","member","member"].map(x=>"Bearer "+x));
});
