import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  decideAcceptInvite,
  decideCreateInvite,
  decideRevokeAdmin,
  visibleInviteStatus,
} from "../src/lib/adminInviteRules.js";

const domains = ["gachon.ac.kr", "gc.gachon.ac.kr"];
const now = new Date("2026-12-12T00:00:00Z");
const later = new Date(now.getTime() + 60 * 60 * 1000).toISOString();
const earlier = new Date(now.getTime() - 60 * 1000).toISOString();

function create(extra = {}) {
  return decideCreateInvite({
    actorIsAdmin: true,
    email: "new.admin@gachon.ac.kr",
    domains,
    adminEmails: ["owner@gachon.ac.kr"],
    invites: [],
    now,
    ...extra,
  });
}

function accept(extra = {}) {
  return decideAcceptInvite({
    token: "one-time",
    guest: false,
    schoolMember: true,
    profileRole: "student",
    loginEmail: "new.admin@gachon.ac.kr",
    now,
    invite: { email: "new.admin@gachon.ac.kr", status: "pending", expiresAt: later },
    ...extra,
  });
}

assert.equal(create().ok, true);
assert.equal(create({ email: "person@gmail.com" }).code, "domain");
assert.equal(create({ email: "owner@gachon.ac.kr" }).code, "already_admin");
assert.equal(
  create({
    invites: [{ email: "new.admin@gachon.ac.kr", status: "pending", expiresAt: later }],
  }).code,
  "duplicate"
);
assert.equal(
  create({
    invites: [{ email: "new.admin@gachon.ac.kr", status: "pending", expiresAt: earlier }],
  }).ok,
  true
);
assert.equal(create({ actorIsAdmin: false }).code, "forbidden");

assert.equal(accept().code, "granted");
assert.equal(accept({ loginEmail: "other@gachon.ac.kr" }).code, "email_mismatch");
assert.equal(accept({ invite: { email: "new.admin@gachon.ac.kr", status: "pending", expiresAt: earlier } }).code, "expired");
assert.equal(accept({ invite: { email: "new.admin@gachon.ac.kr", status: "accepted", expiresAt: later } }).code, "used");
assert.equal(accept({ invite: { email: "new.admin@gachon.ac.kr", status: "cancelled", expiresAt: later } }).code, "cancelled");
assert.equal(accept({ schoolMember: false }).code, "not_school");
assert.equal(accept({ guest: true }).code, "not_school");
assert.equal(accept({ profileRole: "guest" }).code, "not_school");
assert.equal(visibleInviteStatus({ status: "pending", expiresAt: earlier }, now), "expired");

assert.equal(decideRevokeAdmin({ actorIsAdmin: true, targetIsAdmin: true, self: false, adminCount: 2 }).code, "revoked");
assert.equal(decideRevokeAdmin({ actorIsAdmin: true, targetIsAdmin: true, self: true, adminCount: 2 }).code, "self");
assert.equal(decideRevokeAdmin({ actorIsAdmin: true, targetIsAdmin: true, self: false, adminCount: 1 }).code, "last_admin");
assert.equal(decideRevokeAdmin({ actorIsAdmin: false, targetIsAdmin: true, self: false, adminCount: 2 }).code, "forbidden");
assert.equal(
  decideRevokeAdmin({ actorIsAdmin: true, actorStillAdmin: false, targetIsAdmin: true, self: false, adminCount: 2 }).code,
  "forbidden"
);
assert.equal(
  create({ authAdminEmails: ["new.admin@gachon.ac.kr"], adminEmails: ["other@gachon.ac.kr"] }).code,
  "already_admin"
);
assert.equal(
  create({ authAdminEmails: ["owner@gachon.ac.kr"], adminEmails: ["new.admin@gachon.ac.kr"] }).ok,
  true
);
assert.equal(create({ actorIsAdmin: true, actorStillAdmin: false }).code, "forbidden");

const phase3 = readFileSync(new URL("../supabase/phase3-admin-invite.sql", import.meta.url), "utf8");
const rollback = readFileSync(new URL("../supabase/phase3-admin-invite-rollback.sql", import.meta.url), "utf8");
assert.match(phase3, /from auth\.users u/);
assert.doesNotMatch(phase3, /profiles[\s\S]{0,80}email[\s\S]{0,40}already_admin/);
assert.match(phase3, /lock_admin_role_changes\(\)/);
assert.match(phase3, /order by id for update/);
assert.match(rollback, /admin_invites 와 admin_role_events 기록은 남긴다/);
assert.doesNotMatch(rollback, /drop table if exists public\.admin_invites/);
assert.doesNotMatch(rollback, /drop table if exists public\.admin_role_events/);

console.log("admin invite rules ok");
