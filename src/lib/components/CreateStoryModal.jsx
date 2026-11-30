import { useCallback, useEffect, useRef, useState } from "react";
import {
  X,
  UploadCloud,
  Clock,
  AlertCircle,
  Send,
  Plus,
  Trash2,
  GripVertical,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  RotateCcw,
  Shield,
  Film,
} from "lucide-react";
import { apiClient, formatDuration, formatFileSize } from "../../utils/api";
import SafeAvatar from "./SafeAvatar";

const MAX_IMAGE_BYTES = 15 * 1024 * 1024;
const MAX_VIDEO_BYTES = 25 * 1024 * 1024;
const MAX_VIDEO_SECONDS = 60;
const MAX_ITEMS_IN_COMPOSER = 10;

const PRIVACY_LABELS = {
  connections: "All Connections",
  public: "Public to Peers",
  exclude: "Hide From Selected",
  custom: "Close Friends",
  private: "Only Me",
};

const readVideoMetadata = (objectUrl) =>
  new Promise((resolve) => {
    const video = document.createElement("video");
    video.preload = "metadata";
    video.onloadedmetadata = () => {
      const dur = Number.isFinite(video.duration) ? video.duration : 0;
      resolve(dur);
    };
    video.onerror = () => resolve(0);
    video.src = objectUrl;
  });

const CreateStoryModal = ({
  onClose,
  onCreated,
  existingActiveCount = 0,
}) => {
  const [items, setItems] = useState([]);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [draggedIdx, setDraggedIdx] = useState(null);
  const [globalError, setGlobalError] = useState("");
  const [publishing, setPublishing] = useState(false);

  // Audience controls (initialized from saved defaults)
  const [visibility, setVisibility] = useState("connections");
  const [hiddenFrom, setHiddenFrom] = useState([]);
  const [allowedUsers, setAllowedUsers] = useState([]);
  const [connections, setConnections] = useState([]);
  const [showAudiencePicker, setShowAudiencePicker] = useState(false);

  const fileInputRef = useRef(null);
  const itemsRef = useRef(items);
  const abortControllersRef = useRef(new Map());
  const batchIdRef = useRef(`batch-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`);

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  // Revoke object URLs and abort in-flight uploads on unmount
  useEffect(() => {
    const controllers = abortControllersRef.current;
    return () => {
      controllers.forEach((ctrl) => ctrl.abort());
      controllers.clear();
      itemsRef.current.forEach((it) => {
        if (it.previewUrl) URL.revokeObjectURL(it.previewUrl);
      });
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    apiClient
      .get("/api/v1/stories/privacy")
      .then((res) => {
        if (cancelled) return;
        const data = res?.data?.data || {};
        setVisibility(data.storyPrivacy?.visibility || "connections");
        setHiddenFrom(data.storyPrivacy?.hiddenFrom || []);
        setAllowedUsers(data.storyPrivacy?.allowedUsers || []);
        setConnections(data.connections || []);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const addFiles = useCallback(async (fileList) => {
    const files = Array.from(fileList || []);
    if (files.length === 0) return;

    setGlobalError("");
    const currentCount = itemsRef.current.length;
    const remainingSlots = Math.max(0, MAX_ITEMS_IN_COMPOSER - currentCount);
    if (remainingSlots === 0) {
      setGlobalError(`You can select up to ${MAX_ITEMS_IN_COMPOSER} items at a time.`);
      return;
    }

    const errors = [];
    const nextItems = [];

    for (const file of files.slice(0, remainingSlots)) {
      const mime = (file.type || "").toLowerCase();
      const isVideo = mime.startsWith("video/");
      const isImage = mime.startsWith("image/");

      if (!isImage && !isVideo) {
        errors.push(`"${file.name}" is not a supported image or video.`);
        continue;
      }
      if (isImage && file.size > MAX_IMAGE_BYTES) {
        errors.push(`"${file.name}" exceeds the 15 MB image limit.`);
        continue;
      }
      if (isVideo && file.size > MAX_VIDEO_BYTES) {
        errors.push(`"${file.name}" exceeds the 25 MB video limit.`);
        continue;
      }

      const previewUrl = URL.createObjectURL(file);
      let duration = 0;
      if (isVideo) {
        duration = await readVideoMetadata(previewUrl);
        if (duration > MAX_VIDEO_SECONDS) {
          URL.revokeObjectURL(previewUrl);
          errors.push(`"${file.name}" exceeds ${MAX_VIDEO_SECONDS}s story video limit.`);
          continue;
        }
      }

      nextItems.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        file,
        previewUrl,
        mediaType: isVideo ? "video" : "image",
        duration: Math.round(duration),
        caption: "",
        status: "pending", // pending | uploading | uploaded | error | cancelled
        progress: 0,
        error: "",
        uploadedStory: null,
      });
    }

    if (files.length > remainingSlots) {
      errors.push(`Only the first ${remainingSlots} item(s) were added (max ${MAX_ITEMS_IN_COMPOSER}).`);
    }

    if (errors.length > 0) {
      setGlobalError(errors.join(" "));
    }

    if (nextItems.length > 0) {
      setItems((prev) => {
        const merged = [...prev, ...nextItems];
        if (prev.length === 0) setSelectedIndex(0);
        return merged;
      });
    }
  }, []);

  const handleRemoveItem = (id) => {
    const ctrl = abortControllersRef.current.get(id);
    if (ctrl) {
      ctrl.abort();
      abortControllersRef.current.delete(id);
    }
    setItems((prev) => {
      const target = prev.find((it) => it.id === id);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      const next = prev.filter((it) => it.id !== id);
      setSelectedIndex((currIdx) => Math.max(0, Math.min(currIdx, next.length - 1)));
      return next;
    });
  };

  const moveItem = (fromIdx, toIdx) => {
    if (fromIdx === toIdx || fromIdx < 0 || toIdx < 0) return;
    setItems((prev) => {
      if (toIdx >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(fromIdx, 1);
      copy.splice(toIdx, 0, moved);
      if (selectedIndex === fromIdx) setSelectedIndex(toIdx);
      return copy;
    });
  };

  const uploadSingleItem = async (item, position) => {
    const controller = new AbortController();
    abortControllersRef.current.set(item.id, controller);

    setItems((prev) =>
      prev.map((it) =>
        it.id === item.id ? { ...it, status: "uploading", progress: 0, error: "" } : it
      )
    );

    try {
      const formData = new FormData();
      formData.append("media", item.file);
      formData.append("caption", item.caption || "");
      formData.append("duration", String(item.duration || 0));
      formData.append("position", String(position));
      formData.append("batchId", batchIdRef.current);
      formData.append("visibility", visibility);
      formData.append("hiddenFrom", JSON.stringify(hiddenFrom));
      formData.append("allowedUsers", JSON.stringify(allowedUsers));

      const res = await apiClient.post("/api/v1/stories/create", formData, {
        headers: { "content-type": "multipart/form-data" },
        signal: controller.signal,
        onUploadProgress: (progressEvent) => {
          const total = progressEvent.total || item.file.size || 1;
          const pct = Math.min(99, Math.round((progressEvent.loaded / total) * 100));
          setItems((prev) =>
            prev.map((it) => (it.id === item.id ? { ...it, progress: pct } : it))
          );
        },
      });

      const createdStory = res?.data?.data?.story || null;
      abortControllersRef.current.delete(item.id);
      setItems((prev) =>
        prev.map((it) =>
          it.id === item.id
            ? { ...it, status: "uploaded", progress: 100, error: "", uploadedStory: createdStory }
            : it
        )
      );
      if (createdStory) {
        onCreated?.(createdStory, { keepOpen: true });
      }
      return { ok: true, story: createdStory };
    } catch (err) {
      abortControllersRef.current.delete(item.id);
      const isCancelled = err?.code === "ERR_CANCELED" || err?.name === "CanceledError";
      const errMsg = isCancelled
        ? "Upload cancelled"
        : err?.response?.data?.message || "Upload failed";
      setItems((prev) =>
        prev.map((it) =>
          it.id === item.id
            ? { ...it, status: isCancelled ? "cancelled" : "error", error: errMsg }
            : it
        )
      );
      return { ok: false, error: errMsg };
    }
  };

  const handleCancelItem = (itemId) => {
    const ctrl = abortControllersRef.current.get(itemId);
    if (ctrl) {
      ctrl.abort();
      abortControllersRef.current.delete(itemId);
    }
  };

  const handleRetryItem = async (item) => {
    if (!item || item.status === "uploading" || item.status === "uploaded") return;
    const idx = itemsRef.current.findIndex((it) => it.id === item.id);
    const position = existingActiveCount + Math.max(0, idx);
    setPublishing(true);
    const res = await uploadSingleItem(item, position);
    setPublishing(false);
    if (res.ok && itemsRef.current.every((it) => it.id === item.id || it.status === "uploaded")) {
      onCreated?.(null, { keepOpen: false });
    }
  };

  const handlePublishAll = async (e) => {
    e?.preventDefault();
    const pendingOrFailed = itemsRef.current.filter(
      (it) => it.status === "pending" || it.status === "error" || it.status === "cancelled"
    );
    if (pendingOrFailed.length === 0) return;

    setPublishing(true);
    setGlobalError("");

    let allSucceeded = true;
    for (let i = 0; i < itemsRef.current.length; i++) {
      const currentItem = itemsRef.current[i];
      if (!currentItem || currentItem.status === "uploaded") continue;
      const result = await uploadSingleItem(currentItem, existingActiveCount + i);
      if (!result.ok) {
        allSucceeded = false;
      }
    }

    setPublishing(false);

    if (allSucceeded) {
      onCreated?.(null, { keepOpen: false });
    } else {
      setGlobalError(
        "Some items failed or were cancelled. Successfully uploaded items are already live — you can retry or remove remaining items."
      );
    }
  };

  const activeItem = items[selectedIndex] || null;
  const uploadedCount = items.filter((it) => it.status === "uploaded").length;
  const publishableCount = items.filter((it) => it.status !== "uploaded").length;

  const toggleAudienceId = (setter, idStr) => {
    setter((prev) =>
      prev.includes(idStr) ? prev.filter((id) => id !== idStr) : [...prev, idStr]
    );
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Create story"
      onClick={() => {
        if (!publishing) onClose();
      }}
      className="fixed inset-0 z-50 bg-[var(--bg-overlay)] flex-center p-3 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="surface-panel rounded-2xl w-full max-w-2xl max-h-[92dvh] flex flex-col overflow-hidden animate-fade-in-scale"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--border-subtle)] shrink-0">
          <div>
            <h3 className="text-base font-semibold text-[var(--text-primary)]">
              {existingActiveCount > 0 ? "Add to Your Story" : "Create Story"}
            </h3>
            <p className="text-xs text-[var(--text-secondary)] flex items-center gap-1.5 mt-0.5">
              <Clock className="w-3.5 h-3.5 text-[var(--color-primary)]" strokeWidth={1.8} />
              <span>Select up to {MAX_ITEMS_IN_COMPOSER} photos/videos · 24h expiry</span>
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowAudiencePicker((v) => !v)}
              className="px-2.5 py-1.5 rounded-lg btn-secondary text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Shield className="w-3.5 h-3.5 text-[var(--color-primary)]" />
              <span className="hidden sm:inline">{PRIVACY_LABELS[visibility] || "Connections"}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (publishing) {
                  abortControllersRef.current.forEach((ctrl) => ctrl.abort());
                }
                onClose();
              }}
              title="Close"
              aria-label="Close modal"
              className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer"
            >
              <X className="w-4 h-4" strokeWidth={1.8} />
            </button>
          </div>
        </div>

        {/* Scrollable Composer Body */}
        <form onSubmit={handlePublishAll} className="flex-1 overflow-y-auto scrollbar p-5 space-y-4">
          {globalError && (
            <div
              role="alert"
              className="flex items-start gap-2 px-3 py-2 rounded-xl bg-[var(--color-danger-soft)] border border-[var(--color-danger)]/30 text-[var(--color-danger)] text-xs"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={2} />
              <span>{globalError}</span>
            </div>
          )}

          {/* Optional inline audience selector */}
          {showAudiencePicker && (
            <div className="p-3.5 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] space-y-3">
              <div className="flex flex-wrap gap-1.5">
                {Object.entries(PRIVACY_LABELS).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setVisibility(key)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                      visibility === key
                        ? "bg-[var(--color-primary)] text-[var(--text-on-primary)]"
                        : "bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-[var(--border-subtle)]"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {(visibility === "exclude" || visibility === "custom") && connections.length > 0 && (
                <div className="max-h-32 overflow-y-auto scrollbar flex flex-wrap gap-1.5">
                  {connections.map((peer) => {
                    const pid = peer._id?.toString();
                    const active =
                      visibility === "exclude"
                        ? hiddenFrom.includes(pid)
                        : allowedUsers.includes(pid);
                    return (
                      <button
                        key={pid}
                        type="button"
                        onClick={() =>
                          toggleAudienceId(
                            visibility === "exclude" ? setHiddenFrom : setAllowedUsers,
                            pid
                          )
                        }
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium border cursor-pointer ${
                          active
                            ? "bg-[var(--color-primary)] border-[var(--color-primary)] text-[var(--text-on-primary)]"
                            : "bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-primary)]"
                        }`}
                      >
                        <SafeAvatar
                          src={peer.pic}
                          alt={peer.username}
                          className="w-4 h-4 rounded-full object-cover"
                        />
                        <span>{peer.username}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          <input
            ref={fileInputRef}
            id="story-media-input"
            type="file"
            multiple
            accept="image/*,video/*"
            onChange={(e) => {
              addFiles(e.target.files);
              e.target.value = "";
            }}
            className="hidden"
          />

          {activeItem ? (
            <div className="space-y-3">
              {/* Active Item Stage */}
              <div className="relative rounded-xl overflow-hidden bg-[#1B1513] border border-[var(--border-subtle)] h-64 sm:h-72 flex-center">
                {activeItem.mediaType === "video" ? (
                  <video
                    key={activeItem.id}
                    src={activeItem.previewUrl}
                    controls
                    className="max-h-full w-full object-contain"
                  />
                ) : (
                  <img
                    src={activeItem.previewUrl}
                    alt={activeItem.file.name}
                    className="max-h-full w-full object-contain"
                  />
                )}

                <div className="absolute top-2.5 left-2.5 px-2.5 py-1 rounded-lg bg-[#211B19]/85 text-[#F5EAE3] text-[11px] font-medium flex items-center gap-1.5">
                  <span>
                    {selectedIndex + 1} / {items.length}
                  </span>
                  <span>·</span>
                  <span>{formatFileSize(activeItem.file.size)}</span>
                  {activeItem.mediaType === "video" && activeItem.duration > 0 && (
                    <>
                      <span>·</span>
                      <span>{formatDuration(activeItem.duration)}</span>
                    </>
                  )}
                </div>

                {/* Upload progress overlay on active item */}
                {activeItem.status === "uploading" && (
                  <div className="absolute inset-0 bg-[#1B1513]/75 flex-center flex-col gap-3 p-4">
                    <div className="w-48 h-2 rounded-full bg-[#F5EAE3]/20 overflow-hidden">
                      <div
                        className="h-full bg-[var(--color-primary)] transition-[width] duration-150"
                        style={{ width: `${activeItem.progress}%` }}
                      />
                    </div>
                    <p className="text-xs font-medium text-[#F5EAE3]">
                      Uploading... {activeItem.progress}%
                    </p>
                    <button
                      type="button"
                      onClick={() => handleCancelItem(activeItem.id)}
                      className="px-3 py-1 rounded-lg bg-[#B84E46] text-white text-xs font-medium cursor-pointer"
                    >
                      Cancel Upload
                    </button>
                  </div>
                )}
              </div>

              {/* Per-item caption + status */}
              <div className="space-y-1.5">
                <input
                  type="text"
                  disabled={activeItem.status === "uploading" || activeItem.status === "uploaded"}
                  value={activeItem.caption}
                  onChange={(e) => {
                    const nextCaption = e.target.value;
                    setItems((prev) =>
                      prev.map((it) =>
                        it.id === activeItem.id ? { ...it, caption: nextCaption } : it
                      )
                    );
                  }}
                  maxLength={220}
                  placeholder={`Caption for item #${selectedIndex + 1} (optional)...`}
                  className="w-full input-field rounded-xl px-3.5 py-2.5 text-sm disabled:opacity-60"
                />
                {activeItem.error && (
                  <div className="flex items-center justify-between gap-2 text-xs text-[var(--color-danger)] px-1">
                    <span>{activeItem.error}</span>
                    <button
                      type="button"
                      onClick={() => handleRetryItem(activeItem)}
                      className="inline-flex items-center gap-1 font-semibold hover:underline cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" /> Retry
                    </button>
                  </div>
                )}
              </div>

              {/* Drag-and-drop Reorderable Sequence Strip */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)] px-0.5">
                  <span>Drag or use arrows to reorder ({items.length} selected)</span>
                  {items.length < MAX_ITEMS_IN_COMPOSER && !publishing && (
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-1 text-[var(--color-primary)] font-semibold hover:underline cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add more
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2 overflow-x-auto scrollbar pb-1">
                  {items.map((it, idx) => {
                    const isSelected = idx === selectedIndex;
                    return (
                      <div
                        key={it.id}
                        draggable={it.status !== "uploading" && it.status !== "uploaded"}
                        onDragStart={() => setDraggedIdx(idx)}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={() => {
                          if (draggedIdx !== null && draggedIdx !== idx) {
                            moveItem(draggedIdx, idx);
                          }
                          setDraggedIdx(null);
                        }}
                        onClick={() => setSelectedIndex(idx)}
                        className={`relative shrink-0 w-20 rounded-xl overflow-hidden border-2 cursor-pointer transition-all bg-[#1B1513] ${
                          isSelected
                            ? "border-[var(--color-primary)]"
                            : "border-[var(--border-subtle)] hover:border-[var(--border-strong)]"
                        }`}
                      >
                        <div className="w-20 h-20 relative flex-center">
                          {it.mediaType === "video" ? (
                            <div className="w-full h-full relative">
                              <video
                                src={it.previewUrl}
                                muted
                                className="w-full h-full object-cover"
                              />
                              <Film className="w-3.5 h-3.5 text-white absolute bottom-1 left-1 drop-shadow" />
                            </div>
                          ) : (
                            <img
                              src={it.previewUrl}
                              alt={it.file.name}
                              className="w-full h-full object-cover"
                            />
                          )}

                          {/* Order badge */}
                          <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded bg-black/70 text-white text-[10px] font-semibold flex items-center gap-0.5">
                            <GripVertical className="w-2.5 h-2.5 opacity-75" />
                            {idx + 1}
                          </span>

                          {/* Remove button */}
                          {it.status !== "uploading" && it.status !== "uploaded" && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleRemoveItem(it.id);
                              }}
                              title="Remove item"
                              aria-label={`Remove story item ${idx + 1}`}
                              className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/75 text-white hover:bg-[#B84E46] flex-center cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}

                          {/* Status Overlay */}
                          {it.status === "uploaded" && (
                            <div className="absolute inset-0 bg-[#63836C]/45 flex-center">
                              <CheckCircle2 className="w-6 h-6 text-white drop-shadow" />
                            </div>
                          )}
                          {it.status === "uploading" && (
                            <div className="absolute inset-x-0 bottom-0 h-1.5 bg-black/50">
                              <div
                                className="h-full bg-[var(--color-primary)]"
                                style={{ width: `${it.progress}%` }}
                              />
                            </div>
                          )}
                          {(it.status === "error" || it.status === "cancelled") && (
                            <div className="absolute inset-0 bg-[#B84E46]/55 flex-center">
                              <RotateCcw className="w-5 h-5 text-white drop-shadow" />
                            </div>
                          )}
                        </div>

                        {/* Reorder / Cancel controls */}
                        {it.status !== "uploaded" && it.status !== "uploading" && items.length > 1 && (
                          <div className="flex items-center justify-between px-1 py-0.5 bg-[var(--bg-surface)] border-t border-[var(--border-subtle)]">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={(e) => {
                                e.stopPropagation();
                                moveItem(idx, idx - 1);
                              }}
                              aria-label={`Move item ${idx + 1} left`}
                              className="p-0.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowLeft className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === items.length - 1}
                              onClick={(e) => {
                                e.stopPropagation();
                                moveItem(idx, idx + 1);
                              }}
                              aria-label={`Move item ${idx + 1} right`}
                              className="p-0.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowRight className="w-3 h-3" />
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDraggingOver(true);
              }}
              onDragLeave={() => setIsDraggingOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDraggingOver(false);
                addFiles(e.dataTransfer?.files);
              }}
            >
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className={`w-full h-52 rounded-xl border-2 border-dashed transition-colors flex-center flex-col gap-2 cursor-pointer ${
                  isDraggingOver
                    ? "border-[var(--color-primary)] bg-[var(--color-accent-soft)]"
                    : "border-[var(--border-strong)] bg-[var(--bg-secondary)] hover:border-[var(--color-primary)]"
                }`}
              >
                <UploadCloud className="w-8 h-8 text-[var(--color-primary)]" strokeWidth={1.7} />
                <span className="text-sm font-medium text-[var(--text-primary)]">
                  Select or drop photos &amp; videos
                </span>
                <span className="text-xs text-[var(--text-secondary)]">
                  Multi-select supported · Images ≤ 15 MB · Videos ≤ 25 MB / 60s
                </span>
              </button>
            </div>
          )}

          {/* Footer Actions */}
          <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--border-subtle)]">
            <span className="text-xs text-[var(--text-secondary)]">
              {uploadedCount > 0 && `${uploadedCount} published · `}
              {publishableCount > 0 ? `${publishableCount} ready` : ""}
            </span>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={publishing}
                onClick={onClose}
                className="px-4 py-2 rounded-xl text-sm font-medium btn-secondary cursor-pointer disabled:opacity-50"
              >
                {uploadedCount > 0 && publishableCount === 0 ? "Done" : "Cancel"}
              </button>
              <button
                type="submit"
                disabled={publishing || publishableCount === 0}
                className="inline-flex items-center gap-2 px-5 py-2 rounded-xl btn-primary text-sm font-medium disabled:opacity-50 cursor-pointer"
              >
                {publishing ? (
                  <>
                    <span className="w-4 h-4 rounded-full border-2 border-current/30 border-t-current animate-spin" />
                    <span>Publishing...</span>
                  </>
                ) : (
                  <>
                    <Send className="w-4 h-4" strokeWidth={1.8} />
                    <span>
                      {items.some((it) => it.status === "error" || it.status === "cancelled")
                        ? "Retry Failed"
                        : items.length > 1
                        ? `Share ${publishableCount} Stories`
                        : "Share Story"}
                    </span>
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};

export default CreateStoryModal;
