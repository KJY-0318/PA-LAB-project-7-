export const PRIVACY_CONSENT_VERSION = "privacy-v1-draft";
export const PUBLIC_CONSENT_VERSION = "public-v1-draft";
export const AI_CONSENT_VERSION = "ai-v4";

// A restored draft or a missing checkbox never authorizes transfer.
export function acceptsAiTransfer(form) {
  return form.aiConsent === "동의" && form.aiTransferConsent === true;
}

export function aiConsentPayload(form) {
  const allowed = acceptsAiTransfer(form);
  return {
    ai_consent: allowed ? "동의" : "미동의",
    ai_transfer_consent: allowed,
    ai_consent_version: AI_CONSENT_VERSION,
  };
}
export const AUTHOR_PROFILE_CONSENT_VERSION = "author-profile-v1";

export function validConsentForm({ privacyConsent, consent, aiConsent }) {
  return privacyConsent === true && ["동의", "미동의"].includes(consent) && ["동의", "미동의"].includes(aiConsent);
}

/** New posts must accept privacy and public sharing. AI stays optional. */
export function validNewConsentForm({ privacyConsent, consent, aiConsent }) {
  const ai = aiConsent == null || aiConsent === "" ? "미동의" : aiConsent;
  return privacyConsent === true && consent === "동의" && ["동의", "미동의"].includes(ai);
}

/** Author disclosure is stored separately and does not change visibility or the publication consent. */
export function authorPublicFields(form) {
  return { visibility: form?.visibility, authorName: form?.authorName ?? "" };
}
