import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { isPublicPost } from "./domain/post";
import {
  getSession,
  signOut as authSignOut,
  subscribeAuth,
} from "./lib/authRepo";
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
import { loadStore, setPostViewCount, subscribeStore, upsertPost, addReport } from "./lib/postRepo";

const Ctx = createContext(null);

export function StoreProvider({ children }) {
  const [store, setStore] = useState(() => loadStore());
  const [session, setSession] = useState(() => getSession());
  const [engagement, setEngagement] = useState(() => loadEngagement());
  useEffect(() => subscribeStore(() => setStore(loadStore())), []);
  useEffect(() => subscribeAuth(() => setSession(getSession())), []);
  useEffect(() => subscribeEngagement(() => setEngagement(loadEngagement())), []);

  const value = useMemo(() => {
    const viewerId = getViewerId();
    const likesOf = (postId) => likeCount(postId, engagement);
    const viewsOf = (post) => Math.max(post.viewCount || 0, engagement.views.filter((v) => v.postId === post.id).length);

    return {
      store,
      session,
      isAdmin: session?.role === "admin",
      viewerId,
      signOut: authSignOut,
      likesOf,
      viewsOf,
      bookmarksOf: (postId) => bookmarkCount(postId, engagement),
      liked: (postId) => hasLiked(viewerId, postId, engagement),
      bookmarked: (postId) => hasBookmarked(viewerId, postId, engagement),
      myBookmarkIds: userBookmarks(viewerId, engagement).map((x) => x.postId),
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
      savePost: upsertPost,
      addReport,
    };
  }, [store, session, engagement]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp() {
  return useContext(Ctx);
}
