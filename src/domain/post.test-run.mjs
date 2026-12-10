import { deriveSubtype, isPublicPost, normalizePost } from "./post.js";
import { SEED_POSTS } from "../data/seed.js";

const posts = SEED_POSTS.map((p) => normalizePost(p));
console.log("normalized", posts.length, posts.every(Boolean));
console.log("public", posts.filter(isPublicPost).length);
console.log(
  posts.map((p) => `${p.id} ${p.experienceType} ${p.experienceSubtype}`).join("\n")
);
console.log("hidden pending public?", isPublicPost(posts.find((p) => p.id === "hidden-pending")));
