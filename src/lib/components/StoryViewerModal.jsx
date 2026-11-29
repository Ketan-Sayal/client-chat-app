import { useEffect, useState, useCallback, useMemo } from "react";
import {
  X,
  ChevronLeft,
  ChevronRight,
  Eye,
  Trash2,
  Pause,
  Play,
  User as UserIcon,
} from "lucide-react";
import { apiClient, formatTimeAgoOrClock } from "../../utils/api";
import { useAuthContext } from "../../context/AuthContext";
import SafeAvatar from "./SafeAvatar";

const StoryViewerModal = ({
  storyGroups,
  initialUserId = null,
  onClose,
  onUpdated,
}) => {
  const { setStoryGroups } = useAuthContext();
  const [activeUserId, setActiveUserId] = useState(initialUserId);
  const [storyIdx, setStoryIdx] = useState(0);
  const [progress, setProgress] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [showViewers, setShowViewers] = useState(false);

  const groupIdx = useMemo(
    () => storyGroups.findIndex((g) => g.user?._id?.toString() === activeUserId?.toString()),
    [activeUserId, storyGroups]
  );
  const activeGroup = groupIdx >= 0 ? storyGroups[groupIdx] : null;
  const validStories = useMemo(() => {
    const now = Date.now();
    return (activeGroup?.stories || []).filter(
      (s) => !s.expiresAt || new Date(s.expiresAt).getTime() > now
    );
  }, [activeGroup?.stories]);
  const safeStoryIdx = validStories.length > 0
    ? Math.min(storyIdx, validStories.length - 1)
    : 0;
  const activeStory = validStories[safeStoryIdx];

  // Close gracefully if the viewed story/bucket was deleted or expired in real time
  useEffect(() => {
    if (activeUserId && (!activeGroup || !activeStory)) {
      onClose();
    }
  }, [activeGroup, activeStory, activeUserId, onClose]);

  const goNext = useCallback(() => {
    if (!activeGroup) return onClose();
    if (safeStoryIdx < validStories.length - 1) {
      setStoryIdx(safeStoryIdx + 1);
      setProgress(0);
    } else if (groupIdx < storyGroups.length - 1) {
      const nextBucket = storyGroups[groupIdx + 1];
      setActiveUserId(nextBucket?.user?._id || null);
      setStoryIdx(0);
      setProgress(0);
    } else {
      onClose();
    }
  }, [activeGroup, groupIdx, onClose, safeStoryIdx, storyGroups, validStories.length]);

  const goPrev = useCallback(() => {
    if (safeStoryIdx > 0) {
      setStoryIdx(safeStoryIdx - 1);
      setProgress(0);
    } else if (groupIdx > 0) {
      const prevBucket = storyGroups[groupIdx - 1];
      setActiveUserId(prevBucket?.user?._id || null);
      setStoryIdx(Math.max(0, (prevBucket?.stories?.length || 1) - 1));
      setProgress(0);
    }
  }, [groupIdx, safeStoryIdx, storyGroups]);

  // Record view and immediately mark locally as viewed
  useEffect(() => {
    if (!activeStory?._id || activeGroup?.isOwn || activeStory?.isViewedByMe) return;

    const viewedId = activeStory._id;
    setStoryGroups((prev) =>
      prev.map((bucket) => {
        if (bucket.user?._id !== activeGroup.user?._id) return bucket;
        const updatedStories = bucket.stories.map((s) =>
          s._id === viewedId ? { ...s, isViewedByMe: true } : s
        );
        return {
          ...bucket,
          stories: updatedStories,
          hasUnviewed: updatedStories.some((s) => !s.isViewedByMe),
        };
      })
    );

    apiClient.post(`/api/v1/stories/${viewedId}/view`).catch(() => {});
  }, [activeGroup?.isOwn, activeGroup?.user?._id, activeStory?._id, activeStory?.isViewedByMe, setStoryGroups]);

  // Progress timer for image stories
  useEffect(() => {
    if (!activeStory || activeStory.mediaType === "video" || isPaused || showViewers) {
      return;
    }
    const interval = setInterval(() => {
      setProgress((prev) => {
        if (prev >= 100) {
          goNext();
          return 0;
        }
        return prev + 2;
      });
    }, 100);
    return () => clearInterval(interval);
  }, [activeStory, goNext, isPaused, showViewers]);

  const handleDelete = async () => {
    if (!activeStory?._id) return;
    const deletedId = activeStory._id;
    const hasMoreInBucket = validStories.length > 1;
    try {
      await apiClient.delete(`/api/v1/stories/${deletedId}`);
      setStoryGroups((prev) =>
        prev
          .map((bucket) => {
            const remaining = (bucket.stories || []).filter((s) => s._id !== deletedId);
            if (remaining.length === 0) return null;
            return {
              ...bucket,
              stories: remaining,
              hasUnviewed: bucket.isOwn ? false : remaining.some((s) => !s.isViewedByMe),
            };
          })
          .filter(Boolean)
      );
      if (hasMoreInBucket) {
        setStoryIdx((idx) => Math.max(0, Math.min(idx, validStories.length - 2)));
        setProgress(0);
      } else {
        await onUpdated?.();
        onClose();
      }
    } catch (err) {
      console.log("Failed to delete story:", err?.message);
    }
  };

  if (!activeGroup || !activeStory) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Story viewer"
      className="fixed inset-0 z-50 bg-[#1B1513]/92 flex-center p-2 sm:p-6"
    >
      <div className="relative w-full max-w-md h-[88dvh] rounded-2xl overflow-hidden bg-[#211B19] border border-[#493832] shadow-2xl flex flex-col">
        {/* Progress Bars */}
        <div className="absolute top-3 inset-x-3 z-30 flex gap-1.5">
          {validStories.map((st, idx) => {
            const pct = idx < safeStoryIdx ? 100 : idx === safeStoryIdx ? progress : 0;
            return (
              <div key={st._id} className="flex-1 h-1 rounded-full bg-[#F5EAE3]/25 overflow-hidden">
                <div
                  className="h-full bg-[#D08A73] transition-[width] duration-100"
                  style={{ width: `${pct}%` }}
                />
              </div>
            );
          })}
        </div>

        {/* Top Author Info + Controls */}
        <div className="absolute top-6 inset-x-3 z-30 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-full overflow-hidden ring-1 ring-[#F5EAE3]/30 bg-[#2D2421] flex-center text-[#F5EAE3]">
              <SafeAvatar
                src={activeGroup.user?.pic}
                alt={activeGroup.user?.username}
                className="w-full h-full object-cover"
                fallback={<UserIcon className="w-4 h-4" />}
              />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-medium text-[#F5EAE3] truncate">
                {activeGroup.isOwn ? "Your Story" : activeGroup.user?.username}
              </p>
              <p className="text-[11px] text-[#B5A39A]">
                {formatTimeAgoOrClock(activeStory.createdAt)}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {activeStory.mediaType === "image" && (
              <button
                type="button"
                onClick={() => setIsPaused((p) => !p)}
                title={isPaused ? "Resume" : "Pause"}
                aria-label={isPaused ? "Resume story" : "Pause story"}
                className="p-2 rounded-full bg-[#211B19]/65 text-[#F5EAE3] hover:bg-[#211B19]/90 cursor-pointer"
              >
                {isPaused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
              </button>
            )}
            {activeGroup.isOwn && (
              <button
                type="button"
                onClick={handleDelete}
                title="Delete story"
                aria-label="Delete story"
                className="p-2 rounded-full bg-[#211B19]/65 text-[#E1847C] hover:bg-[#B84E46] hover:text-[#FFFAF6] cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              title="Close"
              aria-label="Close story viewer"
              className="p-2 rounded-full bg-[#211B19]/65 text-[#F5EAE3] hover:bg-[#211B19]/90 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Media Display */}
        <div className="relative flex-1 bg-[#14100E] flex-center overflow-hidden">
          {activeStory.mediaType === "video" ? (
            <video
              key={activeStory._id}
              src={activeStory.mediaUrl}
              autoPlay
              playsInline
              controls
              onTimeUpdate={(e) => {
                const vid = e.currentTarget;
                if (vid.duration) {
                  setProgress((vid.currentTime / vid.duration) * 100);
                }
              }}
              onEnded={goNext}
              className="w-full h-full object-contain"
            />
          ) : (
            <img
              src={activeStory.mediaUrl}
              alt={activeStory.caption || "Story"}
              className="w-full h-full object-contain"
            />
          )}

          {/* Left/Right Navigation Arrows */}
          <button
            type="button"
            onClick={goPrev}
            title="Previous story"
            aria-label="Previous story"
            className="absolute left-2 top-1/2 -translate-y-1/2 p-2 rounded-full bg-[#211B19]/60 text-[#F5EAE3] hover:bg-[#211B19]/85 cursor-pointer z-20"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={goNext}
            title="Next story"
            aria-label="Next story"
            className="absolute right-2 top-1/2 -translate-y-1/2 p-2 rounded-full bg-[#211B19]/60 text-[#F5EAE3] hover:bg-[#211B19]/85 cursor-pointer z-20"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>

        {/* Caption & Viewers Footer */}
        {(activeStory.caption || activeGroup.isOwn) && (
          <div className="p-4 bg-[#211B19] border-t border-[#493832] space-y-2 z-30">
            {activeStory.caption && (
              <p className="text-sm text-[#F5EAE3] text-center">{activeStory.caption}</p>
            )}
            {activeGroup.isOwn && (
              <button
                type="button"
                onClick={() => setShowViewers((v) => !v)}
                className="mx-auto flex items-center gap-1.5 text-xs text-[#B5A39A] hover:text-[#F5EAE3] cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>{activeStory.viewers?.length || 0} views</span>
              </button>
            )}
          </div>
        )}

        {/* Viewers List Drawer */}
        {showViewers && activeGroup.isOwn && (
          <div className="absolute inset-x-0 bottom-0 z-40 bg-[#2D2421] border-t border-[#493832] p-4 max-h-56 overflow-y-auto space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#B5A39A]">
                Viewed by ({activeStory.viewers?.length || 0})
              </span>
              <button
                type="button"
                onClick={() => setShowViewers(false)}
                className="text-xs text-[#D08A73] cursor-pointer"
              >
                Close
              </button>
            </div>
            {activeStory.viewers?.length > 0 ? (
              activeStory.viewers.map((v, i) => (
                <div key={i} className="flex items-center gap-2.5">
                  <div className="w-7 h-7 rounded-full overflow-hidden bg-[#382C28] flex-center text-[#F5EAE3]">
                    <SafeAvatar
                      src={v.user?.pic}
                      alt={v.user?.username}
                      className="w-full h-full object-cover"
                      fallback={<UserIcon className="w-3.5 h-3.5" />}
                    />
                  </div>
                  <span className="text-xs text-[#F5EAE3] font-medium flex-1 truncate">
                    {v.user?.username || "User"}
                  </span>
                  <span className="text-[10px] text-[#B5A39A]">
                    {formatTimeAgoOrClock(v.viewedAt)}
                  </span>
                </div>
              ))
            ) : (
              <p className="text-xs text-[#B5A39A]">No viewers yet.</p>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default StoryViewerModal;
