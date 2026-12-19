import test from "node:test";
import assert from "node:assert/strict";
import { aiConsentPayload } from "./consent.js";

test("AI and overseas processing are separate per-post choices", () => {
  for (const aiConsent of ["동의","미동의",null]) {
    for (const aiTransferConsent of [true,false,undefined,"true"]) {
      const expected = aiConsent === "동의" && aiTransferConsent === true;
      assert.deepEqual(aiConsentPayload({aiConsent,aiTransferConsent}),{
        ai_consent: expected ? "동의" : "미동의",
        ai_transfer_consent: expected,
        ai_consent_version: "ai-v4",
      });
    }
  }
});
