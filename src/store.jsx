import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { isPublicPost } from "./domain/post";
import {
  getRuntimeConfig,
  getSession,
  initAuth,
  isAdminSession,
  loadRuntimeConfig,
  requireAdminAccess,
  setTestMode as saveTestMode,
  signOut as authSignOut,
  subscribeAuth,
} from "./lib/authRepo";
import { listPublicLikesRemote, recordPublicViewRemote, togglePublicLikeRemote } from "./lib/engagementApi";
import {
  getViewerId,
  hasBookmarked,
  hasLiked,
  loadEngagement,
  replaceLocalLikes,
  setLocalLiked,
  subscribeEngagement,
  toggleBookmark as repoToggleBookmark,
  userBookmarks,
} from "./lib/engagementRepo";
import { isUuid } from "./lib/postMapper";
import { addRemoteReport, cancelMemberReads, decidePostRevision, loadPostPreviews, loadStore, lookupSubmission, submitExperience, subscribeStore, updateReportStatus, updateReview } from "./lib/postRepo";

const Ctx = createContext(null);

export function StoreProvider({ children }) {
  const [store, setStore] = useState({ posts: [], reports: [], revisions: [], dbError: "", reportsError: "", dbReady: false });
  const [session, setSession] = useState(() => getSession());
  const [authReady, setAuthReady] = useState(false);
  const [runtimeConfig, setRuntimeConfig] = useState(() => getRuntimeConfig());
  const [engagement, setEngagement] = useState(() => loadEngagement());
  const refreshGen = useRef(0);
  const signedOut = useRef(false);

  async function refresh(admin = session?.role === "admin") {
    if (signedOut.current || !getSession()?.isCampusMember) return;
    const gen = ++refreshGen.current;
    const next = await loadStore({ admin });
    if (signedOut.current || gen !== refreshGen.current || !getSession()?.isCampusMember) return;
    setStore(next);
    try {
      const ids = await listPublicLikesRemote(getViewerId());
      if (signedOut.current || gen !== refreshGen.current || !getSession()?.isCampusMember) return;
      replaceLocalLikes(getViewerId(), ids);
    } catch {
      /* RPC 미적용 시 로컬 상태 유지 */
    }
  }

  function clearDbError() {
    setStore((cur) => (cur.dbError || cur.reportsError ? { ...cur, dbError: "", reportsError: "" } : cur));
  }

  async function showPreviews() {
    const gen = ++refreshGen.current;
    clearDbError();
    const next = await loadPostPreviews();
    if (gen !== refreshGen.current || getSession()?.isCampusMember) return;
    setStore({
      posts: next.posts || [],
      reports: [],
      revisions: [],
      dbError: next.dbReady ? "" : next.dbError || "",
      reportsError: "",
      dbReady: Boolean(next.dbReady),
    });
  }

  function patchPostStats(postId, stats) {
    setStore((cur) => ({
      ...cur,
      posts: cur.posts.map((p) =>
        p.id === postId
          ? {
              ...p,
              viewCount: stats.viewCount ?? p.viewCount,
              likeCount: stats.likeCount ?? p.likeCount,
              commentCount: stats.commentCount ?? p.commentCount,
            }
          : p
      ),
    }));
  }

  useEffect(() => {
    initAuth()
      .then((s) => {
        setSession(s);
        setRuntimeConfig(getRuntimeConfig());
      })
      .catch(() => {
        setSession(getSession());
      })
      .finally(() => setAuthReady(true));
    return subscribeAuth(() => setSession(getSession()));
  }, []);

  useEffect(() => {
    if (!authReady) return undefined;
    const allowed = Boolean(session?.userId && session.isCampusMember);
    if (!allowed) {
      showPreviews();
      return undefined;
    }
    signedOut.current = false;
    refresh(session.role === "admin");
    return subscribeStore(() => refresh(session.role === "admin"));
  }, [authReady, session?.userId, session?.role, session?.isCampusMember]);
  useEffect(() => subscribeEngagement(() => setEngagement(loadEngagement())), []);

  const value = useMemo(() => {
    const viewerId = getViewerId();
    const likesOf = (postId) => {
      const post = store.posts.find((p) => p.id === postId);
      return post?.likeCount || 0;
    };
    const viewsOf = (post) => post?.viewCount || 0;

    return {
      store,
      session,
      authReady,
      runtimeConfig,
      isAdmin: isAdminSession(session),
      isGuest: Boolean(session?.isGuest),
      isSchoolMember: Boolean(session?.isSchoolMember),
      canSubmit: Boolean(session?.userId && session.isCampusMember),
      verifyAdmin: requireAdminAccess,
      async reloadRuntimeConfig() {
        const next = await loadRuntimeConfig();
        setRuntimeConfig({ ...next });
        return next;
      },
      async setTestMode(enabled) {
        const on = await saveTestMode(enabled);
        setRuntimeConfig({ ...getRuntimeConfig() });
        return on;
      },
      viewerId,
      async signOut() {
        signedOut.current = true;
        refreshGen.current += 1;
        cancelMemberReads();
        setStore({ posts: [], reports: [], revisions: [], dbError: "", reportsError: "", dbReady: false });
        await authSignOut();
        setSession(null);
        await showPreviews();
      },
      likesOf,
      viewsOf,
      bookmarksOf: () => 0,
      liked: (postId) => hasLiked(viewerId, postId, engagement),
      bookmarked: (postId) => hasBookmarked(viewerId, postId, engagement),
      myBookmarkIds: userBookmarks(viewerId, engagement).map((x) => x.postId),
      refresh,
      patchCommentCount(postId, commentCount) {
        patchPostStats(postId, { commentCount });
      },
      async recordView(post, { adminReview = false, requestId } = {}) {
        if (adminReview || !isPublicPost(post) || !isUuid(post.id) || !isUuid(requestId)) return { counted: false };
        try {
          const result = await recordPublicViewRemote(post.id, viewerId, requestId);
          patchPostStats(post.id, { viewCount: result.view_count });
          return result;
        } catch {
          return { counted: false };
        }
      },
      async toggleLike(postId) {
        if (!isUuid(postId)) return { ok: false, liked: false, count: 0 };
        const result = await togglePublicLikeRemote(postId, viewerId);
        setLocalLiked(viewerId, postId, result.liked);
        patchPostStats(postId, { likeCount: result.like_count });
        return { ok: true, liked: result.liked, count: result.like_count };
      },
      toggleBookmark(postId) {
        return repoToggleBookmark(viewerId, postId);
      },
      async savePost(post, patch) {
        await updateReview(post, patch);
        await refresh(true);
      },
      async decideRevision(id, status, reason, version) {
        const result = await decidePostRevision(id, status, reason, version);
        await refresh(true);
        return result;
      },
      async generateAi(postId, opts) {
        const { generatePostAi } = await import("./lib/aiApi");
        const result = await generatePostAi(postId, opts);
        await refresh(session?.role === "admin");
        return result;
      },
      async saveAi(postId, payload) {
        const { savePostAi } = await import("./lib/aiApi");
        return savePostAi(postId, payload);
      },
      async batchAi(postIds, opts) {
        const { batchGenerateAi } = await import("./lib/aiApi");
        return batchGenerateAi(postIds, opts);
      },
      async submitExperience(form) {
        const result = await submitExperience(form);
        await refresh(session?.role === "admin");
        return result;
      },
      async lookupSubmission(code, token) {
        return lookupSubmission(code, token);
      },
      async addReport(report) {
        await addRemoteReport(report);
        if (session?.role === "admin") await refresh(true);
      },
      async resolveReport(reportId, status = "처리완료") {
        await updateReportStatus(reportId, status);
        await refresh(true);
      },
    };
  }, [store, session, authReady, engagement, runtimeConfig]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp() {
  return useContext(Ctx);
}
