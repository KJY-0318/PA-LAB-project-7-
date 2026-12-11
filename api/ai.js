import { handleAiRequest } from "../server/aiHandler.js";

export default async function handler(req, res) {
  await handleAiRequest(req, res);
}
