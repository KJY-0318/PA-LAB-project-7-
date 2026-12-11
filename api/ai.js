import { handleAiRequest } from "../server/aiHandler.js";

export const config = {
  maxDuration: 30,
};

export default async function handler(req, res) {
  await handleAiRequest(req, res);
}
