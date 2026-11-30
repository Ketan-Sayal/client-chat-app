import { useEffect, useState, useCallback, useMemo, useRef } from "react";
import {
  X,
  ChevronLeft,
  ChevronRight,
  Eye,
  Trash2,
  Pause,
  Play,
  Plus,
  ListOrdered,
  Volume2,
  VolumeX,
  ArrowUp,
  ArrowDown,
  AlertCircle,
  RotateCcw,
  User as UserIcon,
} from "lucide-react";
import { apiClient, formatTimeAgoOrClock } from "../../utils/api";
import { useAuthContext } from "../../context/AuthContext";
import SafeAvatar from "./SafeAvatar";

const IMAGE_DURATION_MS = 5000;
const TICK_MS = 50;

const StoryViewerModal = ({
  storyGroups,
  initialUserId = null,
  onClose,
  onUpdated,
  onAddStory,
}) => {
  const { setStoryGroups, showToast } = useAuthContext();
  const [activeUserId, setActiveUserId] = useState(initialUserId);
  const [storyIdx, setStoryIdx] = useState(0);
  const [progress, setProgress] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [isHoldPaused, setIsHoldPaused] = useState(false);
  const [isTabHidden, setIsTabHidden] = useState(() =>
    typeof document !== "undefined" ? document.hidden : false
  );
  const [isMuted, setIsMuted] = useState(false);
  const [showViewers, setShowViewers] = useState(false);
  const [showManage, setShowManage] = useState(false);
  const [confirmDeleteAll, setConfirmDeleteAll] = useState(false);
  const [mediaError, setMediaError] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [dragOffsetY, setDragOffsetY] = useState(0);

  // Per-story viewer analytics fetched for owner
  const [viewerData, setViewerData] = useState({
    storyId: "",
    viewers: [],
    totalViews: 0,
    hasMore: false,
    nextCursor: null,
    loading: false,
  });

  const videoRef = useRef(null);
  const pointerDownRef = useRef(null);
  const holdTimeoutRef = useRef(null);
  const didHoldRef = useRef(false);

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

  const safeStoryIdx = validStories.length > 0 ? Math.min(storyIdx, validStories.length - 1) : 0;
  const activeStory = validStories[safeStoryIdx];

  // Next story item to preload cleanly without downloading all media at once
  const nextPreloadStory = useMemo(() => {
    if (safeStoryIdx < validStories.length - 1) {
      return validStories[safeStoryIdx + 1];
    }
    if (groupIdx >= 0 && groupIdx < storyGroups.length - 1) {
      const nextBucket = storyGroups[groupIdx + 1];
      return nextBucket?.stories?.[0] || null;
    }
    return null;
  }, [groupIdx, safeStoryIdx, storyGroups, validStories]);

  const effectivePaused = isPaused || isHoldPaused || isTabHidden || showViewers || showManage || mediaError;

  // Close gracefully if active group/story was deleted or expired
  useEffect(() => {
    if (activeUserId && (!activeGroup || !activeStory)) {
      onClose();
    }
  }, [activeGroup, activeStory, activeUserId, onClose]);

  const goNext = useCallback(() => {
    setMediaError(false);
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
    setMediaError(false);
    if (safeStoryIdx > 0) {
      setStoryIdx(safeStoryIdx - 1);
      setProgress(0);
    } else if (groupIdx > 0) {
      const prevBucket = storyGroups[groupIdx - 1];
      setActiveUserId(prevBucket?.user?._id || null);
      setStoryIdx(Math.max(0, (prevBucket?.stories?.length || 1) - 1));
      setProgress(0);
    } else {
      setProgress(0);
    }
  }, [groupIdx, safeStoryIdx, storyGroups]);

  // Pause when browser tab becomes inactive
  useEffect(() => {
    const handleVisibility = () => {
      setIsTabHidden(document.hidden);
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () => document.removeEventListener("visibilitychange", handleVisibility);
  }, []);

  // Desktop keyboard navigation
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        if (showViewers) setShowViewers(false);
        else if (showManage) setShowManage(false);
        else onClose();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        goNext();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        goPrev();
      } else if (e.key === " " || e.code === "Space") {
        e.preventDefault();
        setIsPaused((p) => !p);
      } else if (e.key === "m" || e.key === "M") {
        setIsMuted((m) => !m);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [goNext, goPrev, onClose, showManage, showViewers]);

  // Sync video element play/pause & mute state cleanly
  useEffect(() => {
    const vid = videoRef.current;
    if (!vid || activeStory?.mediaType !== "video") return;
    vid.muted = isMuted;
    if (effectivePaused) {
      vid.pause();
    } else {
      vid.play().catch(() => {});
    }
  }, [activeStory?._id, activeStory?.mediaType, effectivePaused, isMuted]);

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
  }, [
    activeGroup?.isOwn,
    activeGroup?.user?._id,
    activeStory?._id,
    activeStory?.isViewedByMe,
    setStoryGroups,
  ]);

  // Fetch paginated per-item viewers whenever owner opens viewers drawer or switches story item
  const fetchStoryViewers = useCallback(async (storyId, cursor = null, append = false) => {
    if (!storyId) return;
    setViewerData((prev) => ({ ...prev, loading: true, storyId }));
    try {
      const res = await apiClient.get(`/api/v1/stories/${storyId}/viewers`, {
        params: { limit: 30, ...(cursor ? { cursor } : {}) },
      });
      const payload = res?.data?.data || {};
      setViewerData((prev) => ({
        storyId,
        viewers: append ? [...prev.viewers, ...(payload.viewers || [])] : payload.viewers || [],
        totalViews: payload.totalViews || 0,
        hasMore: Boolean(payload.hasMore),
        nextCursor: payload.nextCursor || null,
        loading: false,
      }));
    } catch {
      setViewerData((prev) => ({ ...prev, loading: false }));
    }
  }, []);

  useEffect(() => {
    if (showViewers && activeGroup?.isOwn && activeStory?._id) {
      fetchStoryViewers(activeStory._id);
    }
  }, [showViewers, activeGroup?.isOwn, activeStory?._id, fetchStoryViewers]);

  // Progress timer for image stories
  useEffect(() => {
    if (!activeStory || activeStory.mediaType === "video" || effectivePaused) {
      return;
    }
    const step = (TICK_MS / IMAGE_DURATION_MS) * 100;
    const interval = setInterval(() => {
      setProgress((prev) => {
        if (prev + step >= 100) {
          goNext();
          return 0;
        }
        return prev + step;
      });
    }, TICK_MS);
    return () => clearInterval(interval);
  }, [activeStory, effectivePaused, goNext]);

  const handleDeleteSingle = async (targetStoryId = activeStory?._id) => {
    if (!targetStoryId || busyAction) return;
    setBusyAction(true);
    const hasMoreInBucket = validStories.length > 1;
    try {
      await apiClient.delete(`/api/v1/stories/${targetStoryId}`);
      setStoryGroups((prev) =>
        prev
          .map((bucket) => {
            const remaining = (bucket.stories || []).filter((s) => s._id !== targetStoryId);
            if (remaining.length === 0) return null;
            return {
              ...bucket,
              stories: remaining,
              hasUnviewed: bucket.isOwn ? false : remaining.some((s) => !s.isViewedByMe),
            };
          })
          .filter(Boolean)
      );
      showToast?.("Story deleted", "info");
      if (hasMoreInBucket) {
        setStoryIdx((idx) => Math.max(0, Math.min(idx, validStories.length - 2)));
        setProgress(0);
      } else {
        await onUpdated?.();
        onClose();
      }
    } catch (err) {
      showToast?.(err?.response?.data?.message || "Failed to delete story", "error");
    } finally {
      setBusyAction(false);
    }
  };

  const handleDeleteAll = async () => {
    if (busyAction) return;
    setBusyAction(true);
    try {
      await apiClient.delete("/api/v1/stories/all");
      setStoryGroups((prev) => prev.filter((b) => !b.isOwn));
      showToast?.("All your active stories were deleted", "info");
      onClose();
    } catch (err) {
      showToast?.(err?.response?.data?.message || "Failed to delete all stories", "error");
    } finally {
      setBusyAction(false);
      setConfirmDeleteAll(false);
    }
  };

  const handleReorderOwnerStory = async (fromIdx, toIdx) => {
    if (busyAction || toIdx < 0 || toIdx >= validStories.length || fromIdx === toIdx) return;
    const reordered = [...validStories];
    const [moved] = reordered.splice(fromIdx, 1);
    reordered.splice(toIdx, 0, moved);
    const orderedIds = reordered.map((s) => s._id);

    // Optimistic update
    setStoryGroups((prev) =>
      prev.map((b) => (b.isOwn ? { ...b, stories: reordered } : b))
    );
    if (safeStoryIdx === fromIdx) {
      setStoryIdx(toIdx);
    }

    try {
      await apiClient.patch("/api/v1/stories/reorder", { orderedIds });
    } catch (err) {
      showToast?.(err?.response?.data?.message || "Could not reorder stories", "error");
      onUpdated?.();
    }
  };

  // Hold-to-pause + Tap navigation + Swipe-down-to-close handlers on stage
  const handleStagePointerDown = (e) => {
    if (e.button && e.button !== 0) return;
    didHoldRef.current = false;
    const rect = e.currentTarget.getBoundingClientRect();
    pointerDownRef.current = {
      x: e.clientX,
      y: e.clientY,
      time: Date.now(),
      relX: e.clientX - rect.left,
      width: rect.width,
    };
    if (holdTimeoutRef.current) clearTimeout(holdTimeoutRef.current);
    holdTimeoutRef.current = setTimeout(() => {
      didHoldRef.current = true;
      setIsHoldPaused(true);
    }, 220);
  };

  const handleStagePointerMove = (e) => {
    if (!pointerDownRef.current) return;
    const dy = e.clientY - pointerDownRef.current.y;
    const dx = Math.abs(e.clientX - pointerDownRef.current.x);
    if (dy > 14 && dy > dx) {
      if (holdTimeoutRef.current) clearTimeout(holdTimeoutRef.current);
      setDragOffsetY(Math.min(180, dy));
    }
  };

  const handleStagePointerEnd = (e) => {
    if (holdTimeoutRef.current) {
      clearTimeout(holdTimeoutRef.current);
      holdTimeoutRef.current = null;
    }
    const down = pointerDownRef.current;
    pointerDownRef.current = null;

    if (dragOffsetY > 85) {
      setDragOffsetY(0);
      setIsHoldPaused(false);
      onClose();
      return;
    }
    setDragOffsetY(0);

    if (didHoldRef.current) {
      setIsHoldPaused(false);
      didHoldRef.current = false;
      return;
    }

    if (!down) return;
    const elapsed = Date.now() - down.time;
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
    if (elapsed < 220 && moved < 14 && !showViewers && !showManage) {
      // Tap left third goes back; tap right two-thirds advances
      if (down.relX < down.width * 0.34) {
        goPrev();
      } else {
        goNext();
      }
    }
  };

  if (!activeGroup || !activeStory) return null;

  const displayedViewCount = activeGroup.isOwn
    ? Math.max(
        Number(activeStory.viewsCount) || 0,
        activeStory.viewers?.length || 0,
        viewerData.storyId === activeStory._id ? viewerData.totalViews : 0
      )
    : 0;

  const activeViewersList =
    viewerData.storyId === activeStory._id && viewerData.viewers.length > 0
      ? viewerData.viewers
      : activeStory.viewers || [];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Story viewer"
      className="fixed inset-0 z-50 bg-[#1B1513]/94 flex-center p-0 sm:p-6 select-none"
    >
      <div
        style={{
          transform: dragOffsetY > 0 ? `translateY(${dragOffsetY}px)` : undefined,
          opacity: dragOffsetY > 0 ? Math.max(0.55, 1 - dragOffsetY / 260) : 1,
        }}
        className="relative w-full sm:max-w-md h-dvh sm:h-[88dvh] sm:rounded-2xl overflow-hidden bg-[#211B19] sm:border border-[#493832] shadow-2xl flex flex-col transition-transform duration-150"
      >
        {/* Segmented Progress Bars */}
        <div className="absolute top-3 inset-x-3 z-30 flex gap-1.5 pointer-events-none">
          {validStories.map((st, idx) => {
            const pct = idx < safeStoryIdx ? 100 : idx === safeStoryIdx ? progress : 0;
            return (
              <div key={st._id} className="flex-1 h-1 rounded-full bg-[#F5EAE3]/25 overflow-hidden">
                <div
                  className="h-full bg-[#D08A73] transition-[width] duration-75"
                  style={{ width: `${pct}%` }}
                />
              </div>
            );
          })}
        </div>

        {/* Top Author Info + Controls */}
        <div className="absolute top-6 inset-x-3 z-30 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-full overflow-hidden ring-1 ring-[#F5EAE3]/30 bg-[#2D2421] flex-center text-[#F5EAE3] shrink-0">
              <SafeAvatar
                src={activeGroup.user?.pic}
                alt={activeGroup.user?.username}
                className="w-full h-full object-cover"
                fallback={<UserIcon className="w-4 h-4" />}
              />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-medium text-[#F5EAE3] truncate drop-shadow">
                {activeGroup.isOwn ? "Your Story" : activeGroup.user?.username}
              </p>
              <p className="text-[11px] text-[#E5D8CF]/80 drop-shadow">
                {formatTimeAgoOrClock(activeStory.createdAt)} · {safeStoryIdx + 1}/{validStories.length}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1">
            {activeStory.mediaType === "video" && (
              <button
                type="button"
                onClick={() => setIsMuted((m) => !m)}
                title={isMuted ? "Unmute (M)" : "Mute (M)"}
                aria-label={isMuted ? "Unmute video" : "Mute video"}
                className="p-2 rounded-full bg-[#211B19]/70 text-[#F5EAE3] hover:bg-[#211B19]/90 cursor-pointer"
              >
                {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
            )}

            <button
              type="button"
              onClick={() => setIsPaused((p) => !p)}
              title={effectivePaused ? "Resume (Space)" : "Pause (Space)"}
              aria-label={effectivePaused ? "Resume story" : "Pause story"}
              className="p-2 rounded-full bg-[#211B19]/70 text-[#F5EAE3] hover:bg-[#211B19]/90 cursor-pointer"
            >
              {effectivePaused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
            </button>

            {activeGroup.isOwn && onAddStory && (
              <button
                type="button"
                onClick={onAddStory}
                title="Add more stories"
                aria-label="Add more stories"
                className="p-2 rounded-full bg-[#211B19]/70 text-[#F5EAE3] hover:bg-[#211B19]/90 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
              </button>
            )}

            {activeGroup.isOwn && (
              <button
                type="button"
                onClick={() => {
                  setShowViewers(false);
                  setShowManage((v) => !v);
                }}
                title="Manage & reorder stories"
                aria-label="Manage stories"
                className="p-2 rounded-full bg-[#211B19]/70 text-[#F5EAE3] hover:bg-[#211B19]/90 cursor-pointer"
              >
                <ListOrdered className="w-4 h-4" />
              </button>
            )}

            {activeGroup.isOwn && (
              <button
                type="button"
                disabled={busyAction}
                onClick={() => handleDeleteSingle(activeStory._id)}
                title="Delete this story"
                aria-label="Delete story"
                className="p-2 rounded-full bg-[#211B19]/70 text-[#E1847C] hover:bg-[#B84E46] hover:text-[#FFFAF6] cursor-pointer disabled:opacity-50"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              title="Close (Esc)"
              aria-label="Close story viewer"
              className="p-2 rounded-full bg-[#211B19]/70 text-[#F5EAE3] hover:bg-[#211B19]/90 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Media Display + Gesture Layer */}
        <div
          onPointerDown={handleStagePointerDown}
          onPointerMove={handleStagePointerMove}
          onPointerUp={handleStagePointerEnd}
          onPointerCancel={handleStagePointerEnd}
          className="relative flex-1 bg-[#14100E] flex-center overflow-hidden touch-pan-y"
        >
          {mediaError ? (
            <div className="flex-center flex-col gap-3 p-6 text-center z-20">
              <AlertCircle className="w-8 h-8 text-[#E1847C]" />
              <p className="text-xs text-[#F5EAE3]">Unable to load this story media.</p>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setMediaError(false);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#D08A73] text-[#211B19] text-xs font-semibold cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Retry
              </button>
            </div>
          ) : activeStory.mediaType === "video" ? (
            <video
              ref={videoRef}
              key={activeStory._id}
              src={activeStory.mediaUrl}
              poster={activeStory.thumbnailUrl || undefined}
              autoPlay
              playsInline
              muted={isMuted}
              onTimeUpdate={(e) => {
                const vid = e.currentTarget;
                if (vid.duration) {
                  setProgress((vid.currentTime / vid.duration) * 100);
                }
              }}
              onEnded={goNext}
              onError={() => setMediaError(true)}
              className="w-full h-full object-contain pointer-events-none"
            />
          ) : (
            <img
              key={activeStory._id}
              src={activeStory.mediaUrl}
              alt={activeStory.caption || "Story"}
              onError={() => setMediaError(true)}
              className="w-full h-full object-contain pointer-events-none"
            />
          )}

          {/* Subtle Left/Right Desktop Arrows */}
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              goPrev();
            }}
            title="Previous story"
            aria-label="Previous story"
            className="hidden sm:flex absolute left-2 top-1/2 -translate-y-1/2 p-2 rounded-full bg-[#211B19]/60 text-[#F5EAE3] hover:bg-[#211B19]/85 cursor-pointer z-20"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              goNext();
            }}
            title="Next story"
            aria-label="Next story"
            className="hidden sm:flex absolute right-2 top-1/2 -translate-y-1/2 p-2 rounded-full bg-[#211B19]/60 text-[#F5EAE3] hover:bg-[#211B19]/85 cursor-pointer z-20"
          >
            <ChevronRight className="w-5 h-5" />
          </button>

          {/* Preload ONLY the next single story item */}
          {nextPreloadStory?.mediaUrl && (
            <div className="hidden" aria-hidden="true">
              {nextPreloadStory.mediaType === "video" ? (
                <video src={nextPreloadStory.mediaUrl} preload="metadata" muted />
              ) : (
                <img src={nextPreloadStory.mediaUrl} alt="" />
              )}
            </div>
          )}
        </div>

        {/* Caption & Owner Views Footer */}
        {(activeStory.caption || activeGroup.isOwn) && (
          <div className="p-4 bg-[#211B19] border-t border-[#493832] space-y-2 z-30">
            {activeStory.caption && (
              <p className="text-sm text-[#F5EAE3] text-center break-words">{activeStory.caption}</p>
            )}
            {activeGroup.isOwn && (
              <button
                type="button"
                onClick={() => {
                  setShowManage(false);
                  setShowViewers((v) => !v);
                }}
                className="mx-auto flex items-center gap-1.5 text-xs text-[#B5A39A] hover:text-[#F5EAE3] cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>
                  {displayedViewCount} {displayedViewCount === 1 ? "view" : "views"}
                </span>
              </button>
            )}
          </div>
        )}

        {/* Owner Viewer Analytics Drawer (Per-Item Viewers) */}
        {showViewers && activeGroup.isOwn && (
          <div className="absolute inset-x-0 bottom-0 z-40 bg-[#2D2421] border-t border-[#493832] p-4 max-h-64 overflow-y-auto scrollbar space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#B5A39A]">
                Item #{safeStoryIdx + 1} Viewed by ({displayedViewCount})
              </span>
              <button
                type="button"
                onClick={() => setShowViewers(false)}
                className="text-xs text-[#D08A73] cursor-pointer"
              >
                Close
              </button>
            </div>
            {viewerData.loading && activeViewersList.length === 0 ? (
              <div className="space-y-2 py-2">
                <div className="h-8 rounded-lg bg-[#382C28] animate-pulse" />
                <div className="h-8 rounded-lg bg-[#382C28] animate-pulse" />
              </div>
            ) : activeViewersList.length > 0 ? (
              <>
                {activeViewersList.map((v, i) => (
                  <div key={v.user?._id || i} className="flex items-center gap-2.5">
                    <div className="w-7 h-7 rounded-full overflow-hidden bg-[#382C28] flex-center text-[#F5EAE3]">
                      <SafeAvatar
                        src={v.user?.pic}
                        alt={v.user?.username}
                        className="w-full h-full object-cover"
                        fallback={<UserIcon className="w-3.5 h-3.5" />}
                      />
                    </div>
                    <span className="text-xs text-[#F5EAE3] font-medium flex-1 truncate">
                      {v.user?.name || v.user?.username || "User"}
                    </span>
                    <span className="text-[10px] text-[#B5A39A]">
                      {formatTimeAgoOrClock(v.viewedAt)}
                    </span>
                  </div>
                ))}
                {viewerData.storyId === activeStory._id && viewerData.hasMore && (
                  <button
                    type="button"
                    disabled={viewerData.loading}
                    onClick={() =>
                      fetchStoryViewers(activeStory._id, viewerData.nextCursor, true)
                    }
                    className="w-full py-1.5 rounded-lg bg-[#382C28] text-xs text-[#D08A73] cursor-pointer"
                  >
                    {viewerData.loading ? "Loading..." : "Load more viewers"}
                  </button>
                )}
              </>
            ) : (
              <p className="text-xs text-[#B5A39A]">No viewers for this story item yet.</p>
            )}
          </div>
        )}

        {/* Owner Sequence Management Drawer (Reorder / Delete Individual / Delete All) */}
        {showManage && activeGroup.isOwn && (
          <div className="absolute inset-x-0 bottom-0 z-40 bg-[#2D2421] border-t border-[#493832] p-4 max-h-72 overflow-y-auto scrollbar space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#B5A39A]">
                Manage Stories ({validStories.length})
              </span>
              <div className="flex items-center gap-2">
                {!confirmDeleteAll ? (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteAll(true)}
                    className="text-xs text-[#E1847C] hover:underline cursor-pointer"
                  >
                    Delete All
                  </button>
                ) : (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={handleDeleteAll}
                      className="px-2 py-0.5 rounded bg-[#B84E46] text-white text-[11px] font-medium cursor-pointer"
                    >
                      Confirm All
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteAll(false)}
                      className="text-[11px] text-[#B5A39A] cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => setShowManage(false)}
                  className="text-xs text-[#D08A73] cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>

            <div className="space-y-2">
              {validStories.map((st, idx) => (
                <div
                  key={st._id}
                  className={`flex items-center gap-2.5 p-2 rounded-xl border ${
                    idx === safeStoryIdx
                      ? "bg-[#382C28] border-[#D08A73]/60"
                      : "bg-[#211B19] border-[#493832]"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setStoryIdx(idx);
                      setProgress(0);
                    }}
                    className="w-10 h-10 rounded-lg overflow-hidden bg-black shrink-0 cursor-pointer"
                  >
                    {st.mediaType === "video" ? (
                      <img
                        src={st.thumbnailUrl || ""}
                        alt=""
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <img src={st.mediaUrl} alt="" className="w-full h-full object-cover" />
                    )}
                  </button>

                  <div className="min-w-0 flex-1">
                    <p className="text-xs text-[#F5EAE3] font-medium truncate">
                      {st.caption || `Story #${idx + 1} (${st.mediaType})`}
                    </p>
                    <p className="text-[10px] text-[#B5A39A]">
                      {st.viewsCount ?? st.viewers?.length ?? 0} views
                    </p>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={idx === 0 || busyAction}
                      onClick={() => handleReorderOwnerStory(idx, idx - 1)}
                      aria-label={`Move story ${idx + 1} earlier`}
                      className="p-1 rounded text-[#B5A39A] hover:text-[#F5EAE3] disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === validStories.length - 1 || busyAction}
                      onClick={() => handleReorderOwnerStory(idx, idx + 1)}
                      aria-label={`Move story ${idx + 1} later`}
                      className="p-1 rounded text-[#B5A39A] hover:text-[#F5EAE3] disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() => handleDeleteSingle(st._id)}
                      aria-label={`Delete story ${idx + 1}`}
                      className="p-1 rounded text-[#E1847C] hover:bg-[#B84E46]/25 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default StoryViewerModal;
