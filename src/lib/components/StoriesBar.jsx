import { useEffect, useState } from "react";
import { Plus, Shield, User as UserIcon } from "lucide-react";
import { useAuthContext } from "../../context/AuthContext";
import CreateStoryModal from "./CreateStoryModal";
import StoryViewerModal from "./StoryViewerModal";
import StoryPrivacyModal from "./StoryPrivacyModal";
import SafeAvatar from "./SafeAvatar";

const StoriesBar = () => {
  const { user, storyGroups, setStoryGroups, storiesLoading, refreshStories } = useAuthContext();
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showPrivacyModal, setShowPrivacyModal] = useState(false);
  const [viewerUserId, setViewerUserId] = useState(null);

  // Periodically prune expired stories client-side so 24h expiry is always respected without refresh
  useEffect(() => {
    const pruneExpired = () => {
      const now = Date.now();
      setStoryGroups((prev) => {
        let changed = false;
        const next = prev
          .map((bucket) => {
            const validStories = (bucket.stories || []).filter(
              (s) => !s.expiresAt || new Date(s.expiresAt).getTime() > now
            );
            if (validStories.length !== (bucket.stories || []).length) changed = true;
            if (validStories.length === 0) return null;
            return {
              ...bucket,
              stories: validStories,
              hasUnviewed: bucket.isOwn ? false : validStories.some((s) => !s.isViewedByMe),
            };
          })
          .filter(Boolean);
        return changed ? next : prev;
      });
    };

    pruneExpired();
    const pruneInterval = setInterval(pruneExpired, 10000);
    return () => clearInterval(pruneInterval);
  }, [setStoryGroups]);

  const ownBucket = storyGroups.find((g) => g.isOwn);
  const otherBuckets = storyGroups.filter((g) => !g.isOwn);

  const upsertCreatedStory = (createdStory) => {
    if (!createdStory?._id || !createdStory?.user?._id) return;
    setStoryGroups((prev) => {
      const authorId = createdStory.user._id.toString();
      const idx = prev.findIndex((b) => b.user?._id?.toString() === authorId);
      const enriched = { ...createdStory, isViewedByMe: true };
      const sortSeq = (list) =>
        [...list].sort((a, b) => {
          const posDiff = (a.position ?? 0) - (b.position ?? 0);
          if (posDiff !== 0) return posDiff;
          return new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime();
        });

      if (idx >= 0) {
        if (prev[idx].stories.some((s) => s._id === createdStory._id)) return prev;
        const next = [...prev];
        next[idx] = {
          ...prev[idx],
          stories: sortSeq([...prev[idx].stories, enriched]),
        };
        return next;
      }
      return [
        {
          user: createdStory.user,
          isOwn: true,
          hasUnviewed: false,
          stories: [enriched],
        },
        ...prev,
      ];
    });
  };

  return (
    <div className="px-3.5 py-2.5 border-b border-[var(--border-subtle)] shrink-0 bg-[var(--bg-sidebar)]">
      <div className="flex items-center justify-between mb-2 px-0.5">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
          Stories
        </span>
        <div className="flex items-center gap-2">
          <span className="text-[10px] text-[var(--text-muted)]">24h Status</span>
          <button
            type="button"
            onClick={() => setShowPrivacyModal(true)}
            title="Story privacy & blocked users"
            aria-label="Story privacy settings"
            className="p-1 rounded-md text-[var(--text-secondary)] hover:text-[var(--color-primary)] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
          >
            <Shield className="w-3.5 h-3.5" strokeWidth={1.8} />
          </button>
        </div>
      </div>

      {storiesLoading && storyGroups.length === 0 ? (
        <div className="flex items-center gap-3 pb-1 overflow-hidden">
          {[0, 1, 2, 3].map((slot) => (
            <div key={slot} className="flex flex-col items-center gap-1.5 shrink-0">
              <div className="w-12 h-12 rounded-full skeleton-shimmer" />
              <div className="w-10 h-2.5 rounded skeleton-shimmer" />
            </div>
          ))}
        </div>
      ) : (
        <div className="flex items-center gap-3 overflow-x-auto scrollbar pb-1">
          {/* Add Story / Own Story button */}
          <div className="flex flex-col items-center gap-1 shrink-0">
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  if (ownBucket) {
                    setViewerUserId(ownBucket.user?._id);
                  } else {
                    setShowCreateModal(true);
                  }
                }}
                title={ownBucket ? "View your story" : "Add 24h stories"}
                aria-label={ownBucket ? "View your story" : "Add a story"}
                className={`w-12 h-12 rounded-full p-[2px] cursor-pointer transition-transform duration-150 hover:scale-105 ${
                  ownBucket
                    ? "ring-2 ring-[var(--color-primary)] bg-[var(--bg-surface)]"
                    : "border border-dashed border-[var(--color-primary)]/60 bg-[var(--bg-surface)]"
                }`}
              >
                <div className="w-full h-full rounded-full overflow-hidden bg-[var(--bg-secondary)] flex-center">
                  <SafeAvatar
                    src={user?.pic}
                    alt={user?.username}
                    className="w-full h-full object-cover"
                    fallback={
                      <UserIcon className="w-5 h-5 text-[var(--text-secondary)]" strokeWidth={1.8} />
                    }
                  />
                </div>
              </button>
              <button
                type="button"
                onClick={() => setShowCreateModal(true)}
                title={ownBucket ? "Add more stories" : "Post new story"}
                aria-label="Post new story"
                className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full btn-primary flex-center ring-2 ring-[var(--bg-sidebar)] cursor-pointer"
              >
                <Plus className="w-3 h-3" strokeWidth={2.5} />
              </button>
              {ownBucket?.stories?.length > 1 && (
                <span className="absolute -top-1 -left-1 min-w-[16px] h-4 px-1 rounded-full bg-[var(--bg-surface)] border border-[var(--border-strong)] text-[var(--text-primary)] text-[9px] font-semibold flex-center tabular-nums">
                  {ownBucket.stories.length}
                </span>
              )}
            </div>
            <span className="text-[10px] font-medium text-[var(--text-secondary)] max-w-[54px] truncate">
              {ownBucket ? "Your Story" : "Add"}
            </span>
          </div>

          {/* Connected users' stories */}
          {otherBuckets.map((bucket) => (
            <button
              key={bucket.user?._id}
              type="button"
              onClick={() => setViewerUserId(bucket.user?._id)}
              title={`${bucket.user?.username}'s story (${bucket.stories?.length || 1})${
                bucket.hasUnviewed ? " · New" : ""
              }`}
              aria-label={`View ${bucket.user?.username}'s story`}
              className="flex flex-col items-center gap-1 shrink-0 cursor-pointer group"
            >
              <div className="relative">
                <div
                  className={`w-12 h-12 rounded-full p-[2px] transition-transform duration-150 group-hover:scale-105 ${
                    bucket.hasUnviewed
                      ? "ring-2 ring-[var(--color-primary)] bg-[var(--bg-surface)]"
                      : "ring-1 ring-[var(--border-strong)] bg-[var(--bg-surface)]"
                  }`}
                >
                  <div className="w-full h-full rounded-full overflow-hidden bg-[var(--bg-secondary)] flex-center">
                    <SafeAvatar
                      src={bucket.user?.pic}
                      alt={bucket.user?.username}
                      className="w-full h-full object-cover"
                      fallback={
                        <UserIcon className="w-5 h-5 text-[var(--text-secondary)]" strokeWidth={1.8} />
                      }
                    />
                  </div>
                </div>
                {bucket.hasUnviewed && (
                  <span
                    title="New story"
                    className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-[var(--color-primary)] ring-2 ring-[var(--bg-sidebar)]"
                  />
                )}
                {bucket.stories?.length > 1 && (
                  <span className="absolute -bottom-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-[var(--bg-surface)] border border-[var(--border-strong)] text-[var(--text-primary)] text-[9px] font-semibold flex-center tabular-nums">
                    {bucket.stories.length}
                  </span>
                )}
              </div>
              <span
                className={`text-[10px] max-w-[54px] truncate ${
                  bucket.hasUnviewed
                    ? "font-semibold text-[var(--text-primary)]"
                    : "font-medium text-[var(--text-secondary)]"
                }`}
              >
                {bucket.user?.username}
              </span>
            </button>
          ))}

          {!ownBucket && otherBuckets.length === 0 && (
            <p className="text-[11px] text-[var(--text-muted)] pl-1">
              Share photos or short videos for 24h.
            </p>
          )}
        </div>
      )}

      {showCreateModal && (
        <CreateStoryModal
          existingActiveCount={ownBucket?.stories?.length || 0}
          onClose={() => setShowCreateModal(false)}
          onCreated={(createdStory, opts = {}) => {
            if (createdStory) {
              upsertCreatedStory(createdStory);
            }
            if (!opts.keepOpen) {
              setShowCreateModal(false);
              if (!createdStory) {
                refreshStories();
              }
            }
          }}
        />
      )}

      {showPrivacyModal && (
        <StoryPrivacyModal
          onClose={() => setShowPrivacyModal(false)}
          onSaved={refreshStories}
        />
      )}

      {viewerUserId && (
        <StoryViewerModal
          storyGroups={storyGroups}
          initialUserId={viewerUserId}
          onClose={() => setViewerUserId(null)}
          onUpdated={refreshStories}
          onAddStory={() => {
            setViewerUserId(null);
            setShowCreateModal(true);
          }}
        />
      )}
    </div>
  );
};

export default StoriesBar;
