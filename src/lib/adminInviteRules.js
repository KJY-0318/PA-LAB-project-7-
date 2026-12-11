const STATUSES = new Set(["pending", "accepted", "cancelled"]);

export function normalizeEmail(email) {
  return String(email || "").trim().toLowerCase();
}

export function isSchoolEmail(email, domains) {
  const value = normalizeEmail(email);
  const at = value.lastIndexOf("@");
  if (at < 1) return false;
  return (domains || []).includes(value.slice(at + 1));
}

export function visibleInviteStatus(invite, now) {
  if (!invite || !STATUSES.has(invite.status)) return "cancelled";
  if (invite.status === "pending" && new Date(invite.expiresAt).getTime() <= now.getTime()) return "expired";
  return invite.status;
}

export function decideCreateInvite(input) {
  const email = normalizeEmail(input.email);
  const stillAdmin = input.actorStillAdmin === undefined ? input.actorIsAdmin : input.actorStillAdmin;
  if (!stillAdmin) return { ok: false, code: "forbidden" };
  if (!isSchoolEmail(email, input.domains)) return { ok: false, code: "domain" };
  const trustedAdmins = input.authAdminEmails || input.adminEmails || [];
  if (trustedAdmins.map(normalizeEmail).includes(email)) return { ok: false, code: "already_admin" };
  const active = (input.invites || []).some(
    (invite) => normalizeEmail(invite.email) === email && visibleInviteStatus(invite, input.now) === "pending"
  );
  if (active) return { ok: false, code: "duplicate" };
  return { ok: true, email };
}

export function decideAcceptInvite(input) {
  if (!input.token) return { ok: false, code: "missing" };
  if (input.guest || !input.schoolMember) return { ok: false, code: "not_school" };
  if (input.profileRole === "guest") return { ok: false, code: "not_school" };
  const invite = input.invite;
  if (!invite) return { ok: false, code: "missing" };
  const status = visibleInviteStatus(invite, input.now);
  if (status === "expired") return { ok: false, code: "expired" };
  if (status === "cancelled") return { ok: false, code: "cancelled" };
  if (status === "accepted") return { ok: false, code: "used" };
  if (status !== "pending") return { ok: false, code: "missing" };
  if (normalizeEmail(input.loginEmail) !== normalizeEmail(invite.email)) return { ok: false, code: "email_mismatch" };
  if (input.profileRole === "admin") return { ok: true, code: "already_admin" };
  if (input.profileRole !== "student") return { ok: false, code: "forbidden" };
  return { ok: true, code: "granted" };
}

export function decideRevokeAdmin(input) {
  if (input.self) return { ok: false, code: "self" };
  const stillAdmin = input.actorStillAdmin === undefined ? input.actorIsAdmin : input.actorStillAdmin;
  if (!stillAdmin) return { ok: false, code: "forbidden" };
  if (!input.targetIsAdmin) return { ok: false, code: "not_admin" };
  if ((input.adminCount || 0) <= 1) return { ok: false, code: "last_admin" };
  return { ok: true, code: "revoked" };
}
