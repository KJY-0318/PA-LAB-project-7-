export const LOGIN_NOTICE = "login-v1";

export async function loginReceipt(client, userId, accept = false) {
  if (!userId || typeof accept !== "boolean") throw new Error("Invalid consent request");
  const { data, error } = await client.rpc("login_privacy_consent", {
    p_user_id: userId,
    p_version: LOGIN_NOTICE,
    p_accept: accept,
  });
  if (error) throw error;
  if (!accept && data === null) return null;
  if (typeof data !== "string" || !Number.isFinite(Date.parse(data))) {
    throw new Error("Missing consent receipt");
  }
  return data;
}
