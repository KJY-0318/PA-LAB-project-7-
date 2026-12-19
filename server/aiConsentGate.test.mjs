import test from "node:test";
import assert from "node:assert/strict";
import { handleAiRequest } from "./aiHandler.js";

test("AI transmission requires explicit current approval, even for force and batch", async t => {
  const env = process.env;
  process.env = { ...env, OPENAI_TRANSFER_ENABLED: "true", OPENAI_API_KEY: "fake", OPENAI_BASE_URL: "https://mock.invalid/v1",
    VITE_SUPABASE_URL: "https://db.invalid", VITE_SUPABASE_PUBLISHABLE_KEY: "fake" };
  t.after(() => { process.env = env; });
  let version, post, calls, saved, checks, revokeAt;
  t.mock.method(globalThis,"fetch",async (url,options) => {
    const path = new URL(url).pathname;
    if (path.endsWith("/is_admin")) return Response.json(true);
    if (path.endsWith("/current_ai_consent_version")) return Response.json(++checks === revokeAt ? null : version);
    if (path.endsWith("/posts")) return Response.json([post]);
    if (path.endsWith("/apply_post_ai")) {
      const args = JSON.parse(options.body);
      if (args.p_status === "ready") {
        saved++;
        post.ai_summary = args.p_summary;
        post.ai_tags = args.p_tags;
      }
      return Response.json({ok:true});
    }
    if (path.endsWith("/chat/completions")) {
      calls++;
      const summary = ["book-open","award","users"].map(icon => ({icon,headline:icon,detail:"가상의 글로 자동 생성과 저장 동작을 확인합니다."}));
      const content = JSON.stringify({summary,tags:["인턴","면접"]});
      return Response.json({choices:[{message:{content}}]});
    }
    throw Error("Unexpected mock route");
  });
  async function run(v, overrides={}, at=0, batch=false) {
    calls = saved = checks = 0;
    version = v;
    revokeAt = at;
    post = {id:"123",edit_version:1,title:"예시",content:"테스트",ai_consent:"동의",consent:"동의",review_status:"승인",...overrides};
    const body = batch ? {action:"batch",postIds:["123"],confirm:true,force:true} : {postId:"123",force:true};
    const res = {setHeader(){},end(s){this.data=JSON.parse(s)}};
    await handleAiRequest({method:"POST",headers:{authorization:"Bearer test"},body},res);
    assert.equal(res.statusCode,200,JSON.stringify(res.data));
    return [calls,saved];
  }
  for (const v of [null,"ai-v1-draft","ai-v2","ai-v3"]) {
    assert.deepEqual(await run(v),[0,0]);
    assert.deepEqual(await run(v,{},0,true),[0,0]);
  }
  for (const change of [{ai_consent:"미동의"},{review_status:"검토대기"},{consent:"미동의"}])
    assert.deepEqual(await run("ai-v4",change),[0,0]);
  assert.deepEqual(await run("ai-v4",{},2),[0,0]);
  assert.deepEqual(await run("ai-v4",{},3),[1,0]);
  assert.deepEqual(await run("ai-v4"),[1,1]);
});
