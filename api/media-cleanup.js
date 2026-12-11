import { handleMediaCleanup } from "../server/mediaCleanup.js";

export const config = {
  maxDuration: 30,
};

export default async function handler(req, res) {
  await handleMediaCleanup(req, res);
}
