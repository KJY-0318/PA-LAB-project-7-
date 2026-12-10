import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { isPublicPost } from "./domain/post";
import { getSession, initAuth, isAdminSession, requireAdminAccess, signOut as authSignOut, subscribeAuth } from "./lib/authRepo";
import {
  bookmarkCount,
  getViewerId,
  hasBookmarked,
  hasLiked,
  likeCount,
  loadEngagement,
  recordPublicView,
  subscribeEngagement,
  toggleBookmark as repoToggleBookmark,
  toggleLike as repoToggleLike,
  userBookmarks,
} from "./lib/engagementRepo";
import {
  addRemoteReport,
  loadStore,
  lookupSubmission,
  setPostViewCount,
  submitExperience,
  subscribeStore,
  updateReview,
} from "./lib/postRepo";

const Ctx = createContext(null);

export function StoreProvider({ children }) {
  const [store, setStore] = useState({ posts: [], reports: [], dbError: "", dbReady: false });
  const [session, setSession] = useState(() => getSession());
  const [authReady, setAuthReady] = useState(false);
  const [engagement, setEngagement] = useState(() => loadEngagement());

  async function refresh(admin = session?.role === "admin") {
    const next = await loadStore({ admin });
    setStore(next);
  }

  useEffect(() => {
    initAuth().then((s) => {
      setSession(s);
      setAuthReady(true);
    });
    return subscribeAuth(() => setSession(getSession()));
  }, []);

  useEffect(() => {
    refresh(session?.role === "admin");
  }, [session?.role]);

  useEffect(() => subscribeStore(() => refresh(session?.role === "admin")), [session?.role]);
  useEffect(() => subscribeEngagement(() => setEngagement(loadEngagement())), []);

  const value = useMemo(() => {
    const viewerId = getViewerId();
    const likesOf = (postId) => likeCount(postId, engagement);
    const viewsOf = (post) => Math.max(post.viewCount || 0, engagement.views.filter((v) => v.postId === post.id).length);

    return {
      store,
      session,
      authReady,
      isAdmin: isAdminSession(session),
      verifyAdmin: requireAdminAccess,
      viewerId,
      async signOut() {
        await authSignOut();
        setSession(null);
        const next = await loadStore({ admin: false });
        setStore(next);
      },
      likesOf,
      viewsOf,
      bookmarksOf: (postId) => bookmarkCount(postId, engagement),
      liked: (postId) => hasLiked(viewerId, postId, engagement),
      bookmarked: (postId) => hasBookmarked(viewerId, postId, engagement),
      myBookmarkIds: userBookmarks(viewerId, engagement).map((x) => x.postId),
      refresh,
      recordView(post, { adminReview = false } = {}) {
        const result = recordPublicView({
          postId: post.id,
          viewerId,
          isPublic: isPublicPost(post),
          isAdminReview: adminReview,
        });
        if (result.counted) setPostViewCount(post.id, result.views);
        return result;
      },
      toggleLike(postId) {
        return repoToggleLike(viewerId, postId);
      },
      toggleBookmark(postId) {
        return repoToggleBookmark(viewerId, postId);
      },
      async savePost(post, patch) {
        await updateReview(post, patch);
        await refresh(true);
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
      },
    };
  }, [store, session, authReady, engagement]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp() {
  return useContext(Ctx);
}
