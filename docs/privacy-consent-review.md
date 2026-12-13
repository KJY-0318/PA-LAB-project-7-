# Experience post consent review

Status: implementation draft, not ready for production. The UI and SQL intentionally mark consent wording `*-v1-draft`; do not deploy the privacy feature until the open policy decisions below are resolved and consent versions are finalized.

## Observed data flows in this repository

- A post contains its title, four written sections, experience/category fields, preparation period, optional name and visibility choice, public-consent state, AI-consent state, review status, and edit metadata. The schema also has `submitted_by`, `owner_email`, a unique submitter code, and a private lookup-token hash. The exact currently deployed `submit_experience` definition is not established by source inspection alone; repository revisions differ on whether the authenticated email is copied into `owner_email`.
- Login uses Supabase Auth with a Gachon-account flow. The profile schema stores an account ID, email, display name, and role. The writing form has no phone, student-number, or address inputs. Authors can view, edit, and delete their own posts in My Page; selecting public consent as “미동의” withdraws public display under the existing flow.
- Post text and private media records are stored in Supabase. The Storage bucket is configured as private; photo URLs are issued as signed URLs. This change does not alter Storage policies or media handling.
- AI generation is server-side and gated on public consent, approval, and AI consent. It sends the post type, career field, subtype, preparation period, title, short tip, and the four text sections to the OpenAI API (default model in source: `gpt-4o-mini`). It does not send the photo file or account identifier. A sanitizer replaces patterns that look like email addresses, phone numbers, and 9–10 digit identifiers; this is not complete de-identification. The generated summary and tags are saved in Supabase.
- No automatic post-retention/deletion period or general privacy contact was found in the repository. Hosting, auth-provider and processor logs/settings are not fully represented in source files.

## Consent screen copy

The writing screen now separates three choices:

1. Required: account and author information for service operation and post management.
2. Optional: public display of text and photos after approval. New posts start with no public choice selected.
3. Optional: AI summary and search tags. The default is “미동의”; declining does not prevent submission.

The prototype shows a short explanation and two radio options for each item. The wording and version identifiers remain drafts.

## Consent persistence proposal

`supabase/privacy-consent-v1.sql` adds `privacy_consent`, `privacy_consent_version`, and server-stamped `privacy_consent_at` fields plus a consent-event ledger for privacy, public-display, and AI choices. Old rows default to `privacy_consent=false`, receive no timestamp/version, and are not backfilled. The trigger records explicit author saves. Deleting a post cascades its consent events to avoid leaving a linkable record behind; the appropriate retention rule for these events still needs an operator decision. New consent RPCs validate the required choice and version on the server before calling existing save functions. Existing post rows, media, reviews, views, likes, and comments are untouched.

Each successful consent-aware author save records all three choices, including saves with an unchanged body and saves by an administrator of their own post. The consent trigger runs after `posts_guard_write` so it sees the assigned author. It rejects direct writes to the privacy consent state, version, and timestamp. If public consent is withdrawn and Phase8 retains the old AI setting, the trigger saves the explicit AI choice. The ledger records the saved choices and rejects any mismatch with the request. Private posts remain ineligible for AI generation under the existing rules. Legacy saves during the transition do not produce consent events.

## Deployment and rollback

The rollout switch lives in `post_consent_settings`. Validated consent choices pass from the RPC to the triggers through `post_consent_write_context`, scoped to the connection, transaction, and author. Both tables have RLS and deny access to API roles. The wrappers clear the context after each save. An exception rolls back the context insert as part of the transaction. The consent migration does not set custom PostgreSQL parameters.

1. Finalize the policy and align the wording version in the client and SQL. Check the live schema and grants against Phase8 and exercise the migration on a separate database. Confirm the consent wrapper owner can still invoke the three legacy functions after their API grants are removed.
2. Apply `supabase/privacy-consent-v1.sql` once. Keep the existing app live and verify both RPC generations with a non-admin author and an administrator writing as an author.
3. Deploy the consent-aware frontend. Verify signup/login, new registration, edit, consent-only save, withdrawal, AI opt-out, rich documents and photos, and administrator review. Account for old tabs or cached assets before closing compatibility.
4. Apply `supabase/privacy-consent-v1-enforce.sql`. It removes authenticated access to the old content-save RPCs, retaining them for internal wrapper calls, and activates the author write guard. Old tabs must reload after this step.
5. For rollback, run `supabase/privacy-consent-v1-rollback.sql` first and check both RPC generations. Then restore the prior frontend if needed. The rollback returns to compatibility mode. It retains the columns, ledger rows, and consent-aware RPCs so the new frontend can still save while the rollback rolls out.

Deleting a post still cascades to its consent events. Deleting the actor account sets the event's actor ID to null when the post remains. These existing database actions are separate from the rollback and do not set a retention policy.

## Decisions required before production

- Who is the legally responsible data controller/operating organization, and what postal/contact information should be displayed?
- What are retention periods for rejected/private/approved posts, photos, account/profile data, consent logs, and backups? What deletion schedule and backup expiry applies?
- Which team handles access, correction, deletion, public-consent withdrawal, and account-deletion requests? Current My Page covers post-level view/edit/delete, but there is no general contact workflow in the repository.
- Confirm Supabase project region, Vercel hosting/log locations, OpenAI API account processing/retention settings, subprocessors, and whether each path includes an overseas transfer. Document recipient, country/region, transfer basis, transferred data, and applicable safeguards as required by the operator's review.
- Confirm whether `owner_email` is populated in the live database's `submit_experience` function and whether any external analytics/diagnostic services collect visitor or account data.
- Review final Korean notice, consent record access/retention, wording version identifiers, and who may read the consent ledger.

## Validation boundary

UI behavior and SQL shape can be checked with repository tests and build. No real Supabase insert/update, administrator approval, storage access, or legal compliance conclusion is claimed here. Production SQL application and privacy-feature deployment remain pending.
