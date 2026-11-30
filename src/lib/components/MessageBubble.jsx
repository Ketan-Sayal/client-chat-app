import { useEffect, useRef, useState } from "react";
import {
  Check,
  CheckCheck,
  Download,
  FileText,
  MoreVertical,
  Pencil,
  Pin,
  SmilePlus,
  Trash2,
  X,
  Ban,
} from "lucide-react";
import { formatFileSize, formatTimeAgoOrClock } from "../../utils/api";
import VoicePlayer from "./VoicePlayer";

const QUICK_EMOJIS = ["👍", "❤️", "😂", "😮", "😢", "🔥"];

const MessageBubble = ({
  messageData,
  isOwn,
  isGroup = false,
  currentUserId,
  onReact,
  onPin,
  onEdit,
  onDelete,
  onDeleteForMe,
  onDeleteForEveryone,
  isDeleting = false,
  deleteWindowMs = 0,
  onImageClick,
}) => {
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [showOptionsMenu, setShowOptionsMenu] = useState(false);
  const [openMenuDownward, setOpenMenuDownward] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editValue, setEditValue] = useState(messageData?.message || "");
  const [savingEdit, setSavingEdit] = useState(false);

  const menuContainerRef = useRef(null);
  const menuRef = useRef(null);
  const triggerBtnRef = useRef(null);

  const computeMenuDirection = () => {
    const rect = menuContainerRef.current?.getBoundingClientRect();
    if (!rect) return false;
    return rect.top < 170;
  };

  useEffect(() => {
    if (showOptionsMenu) {
      requestAnimationFrame(() => {
        const firstItem = menuRef.current?.querySelector('[role="menuitem"]');
        firstItem?.focus();
      });
    }
  }, [showOptionsMenu]);

  const msgId = messageData?._id;
  const isDeleted = Boolean(messageData?.deletedForEveryone || messageData?.isDeleted);
  const type = messageData?.messageType || "text";
  const attachment = messageData?.attachment;
  const time = formatTimeAgoOrClock(messageData?.createdAt);

  const createdMs = messageData?.createdAt ? new Date(messageData.createdAt).getTime() : 0;
  const withinDeleteWindow =
    !deleteWindowMs || !createdMs || Number.isNaN(createdMs)
      ? true
      : Date.now() - createdMs <= deleteWindowMs;
  const canDeleteForEveryone = Boolean(isOwn && !isDeleted && withinDeleteWindow);

  useEffect(() => {
    if (!showOptionsMenu) return;
    const handlePointerDown = (e) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(e.target)) {
        setShowOptionsMenu(false);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        setShowOptionsMenu(false);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [showOptionsMenu]);

  // Group reactions by emoji: { emoji, count, userReacted }
  const reactionBuckets = [];
  if (Array.isArray(messageData?.reactions)) {
    const map = new Map();
    messageData.reactions.forEach((r) => {
      if (!r?.emoji) return;
      const rUserId = r.user?._id ? r.user._id.toString() : r.user?.toString();
      if (!map.has(r.emoji)) {
        map.set(r.emoji, { emoji: r.emoji, count: 0, userReacted: false });
      }
      const bucket = map.get(r.emoji);
      bucket.count += 1;
      if (rUserId === currentUserId?.toString()) {
        bucket.userReacted = true;
      }
    });
    map.forEach((v) => reactionBuckets.push(v));
  }

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editValue.trim() || !msgId) return;
    setSavingEdit(true);
    await onEdit(msgId, editValue.trim());
    setSavingEdit(false);
    setIsEditing(false);
  };

  const handleDownload = async () => {
    if (!attachment?.url) return;
    try {
      const response = await fetch(attachment.url);
      const blob = await response.blob();
      const blobUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = blobUrl;
      link.download = attachment.fileName || "download";
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(blobUrl);
    } catch {
      window.open(attachment.url, "_blank", "noopener,noreferrer");
    }
  };

  const handleDeleteForMeClick = () => {
    if (!msgId || isDeleting) return;
    setShowOptionsMenu(false);
    if (onDeleteForMe) {
      onDeleteForMe(msgId);
    } else {
      onDelete?.(msgId, "me");
    }
  };

  const handleDeleteForEveryoneClick = () => {
    if (!msgId || isDeleting || !canDeleteForEveryone) return;
    setShowOptionsMenu(false);
    if (onDeleteForEveryone) {
      onDeleteForEveryone(messageData);
    } else {
      onDelete?.(msgId, "everyone");
    }
  };

  const renderStatusTicks = () => {
    if (!isOwn || isDeleted || !msgId) return null;
    const status = messageData?.status || "sent";
    if (status === "seen") {
      return (
        <span title="Seen" className="inline-flex items-center opacity-100">
          <CheckCheck className="w-3.5 h-3.5" strokeWidth={2.2} />
        </span>
      );
    }
    if (status === "delivered") {
      return (
        <span title="Delivered" className="inline-flex items-center opacity-75">
          <CheckCheck className="w-3.5 h-3.5" strokeWidth={2} />
        </span>
      );
    }
    return (
      <span title="Sent" className="inline-flex items-center opacity-65">
        <Check className="w-3.5 h-3.5" strokeWidth={2} />
      </span>
    );
  };

  const senderName =
    messageData?.user?.name ||
    messageData?.user?.username ||
    messageData?.user?.userDetails?.username ||
    "User";

  return (
    <div
      id={msgId ? `msg-${msgId}` : undefined}
      className={`group flex flex-col w-full animate-fade-in-up ${
        showOptionsMenu || showEmojiPicker ? "relative z-50" : "relative z-0"
      } ${isOwn ? "items-end" : "items-start"} ${
        isDeleting ? "opacity-60 pointer-events-none" : ""
      }`}
    >
      {/* Sender label in group chats */}
      {isGroup && !isOwn && (
        <span className="text-[11px] font-medium text-[var(--color-primary)] ml-2 mb-0.5">
          {senderName}
        </span>
      )}

      <div
        className={`relative flex items-end gap-1.5 max-w-[88%] sm:max-w-[74%] lg:max-w-[62%] ${
          isOwn ? "flex-row-reverse" : "flex-row"
        }`}
      >
        {/* Message Bubble */}
        <div
          onContextMenu={(e) => {
            if (!msgId || isEditing) return;
            e.preventDefault();
            setShowEmojiPicker(false);
            setOpenMenuDownward(computeMenuDirection());
            setShowOptionsMenu(true);
          }}
          className={`relative px-3.5 py-2.5 rounded-2xl transition-colors ${
            isDeleted
              ? "bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-muted)] italic"
              : isOwn
              ? "rounded-br-sm bg-[var(--bg-bubble-out)] text-[var(--text-bubble-out)]"
              : "rounded-bl-sm bg-[var(--bg-bubble-in)] border border-[var(--border-subtle)] text-[var(--text-primary)]"
          }`}
        >
          {/* Pinned indicator */}
          {messageData?.isPinned && !isDeleted && (
            <div
              className={`flex items-center gap-1 text-[10px] font-semibold mb-1 ${
                isOwn ? "opacity-90" : "text-[var(--color-primary)]"
              }`}
            >
              <Pin className="w-3 h-3" strokeWidth={2} />
              <span>Pinned</span>
            </div>
          )}

          {isDeleted ? (
            <div className="flex items-center gap-1.5 text-xs sm:text-sm">
              <Ban className="w-3.5 h-3.5 shrink-0" />
              <span>This message was deleted</span>
            </div>
          ) : isEditing ? (
            <form onSubmit={handleSaveEdit} className="flex flex-col gap-2 min-w-[200px]">
              <input
                type="text"
                autoFocus
                value={editValue}
                onChange={(e) => setEditValue(e.target.value)}
                className="w-full rounded-lg px-2.5 py-1.5 text-sm bg-[var(--bg-input)] text-[var(--text-primary)] border border-[var(--border-strong)] outline-none"
              />
              <div className="flex items-center justify-end gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setIsEditing(false);
                    setEditValue(messageData?.message || "");
                  }}
                  title="Cancel edit"
                  className="p-1 rounded-md bg-black/15 hover:bg-black/25 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  title="Save edit"
                  className="p-1 rounded-md bg-[var(--color-success)] text-[#FFFAF6] cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-2">
              {/* Image Preview */}
              {type === "image" && attachment?.url && (
                <button
                  type="button"
                  onClick={() => onImageClick?.(attachment.url, attachment.fileName)}
                  className="block rounded-xl overflow-hidden max-w-xs cursor-zoom-in"
                >
                  <img
                    src={attachment.url}
                    alt={attachment.fileName || "Image"}
                    className="max-h-72 w-full object-cover rounded-xl"
                  />
                </button>
              )}

              {/* Video Attachment */}
              {type === "video" && attachment?.url && (
                <video
                  src={attachment.url}
                  controls
                  playsInline
                  className="max-h-72 max-w-xs w-full rounded-xl bg-black"
                />
              )}

              {/* Voice Message */}
              {type === "voice" && attachment?.url && (
                <VoicePlayer
                  url={attachment.url}
                  durationHint={attachment.duration}
                  isOwn={isOwn}
                />
              )}

              {/* Document / PDF / File Attachment */}
              {type === "file" && attachment?.url && (
                <div
                  className={`flex items-center gap-3 p-2.5 rounded-xl border ${
                    isOwn
                      ? "bg-black/10 border-current/20"
                      : "bg-[var(--bg-secondary)] border-[var(--border-subtle)]"
                  }`}
                >
                  <div
                    className={`w-10 h-10 rounded-lg flex-center shrink-0 ${
                      isOwn
                        ? "bg-current/15 text-current"
                        : "bg-[var(--color-accent-soft)] text-[var(--color-primary)]"
                    }`}
                  >
                    <FileText className="w-5 h-5" strokeWidth={1.8} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs sm:text-sm font-medium truncate">
                      {attachment.fileName || "Document"}
                    </p>
                    <p className="text-[11px] truncate opacity-80">
                      {formatFileSize(attachment.fileSize)} ·{" "}
                      {(attachment.mimeType?.split("/")[1] || "FILE").toUpperCase()}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleDownload}
                    title="Download file"
                    aria-label={`Download ${attachment.fileName || "file"}`}
                    className={`p-2 rounded-lg shrink-0 cursor-pointer transition-colors ${
                      isOwn
                        ? "bg-current/15 hover:bg-current/25 text-current"
                        : "bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[var(--color-primary)] border border-[var(--border-subtle)]"
                    }`}
                  >
                    <Download className="w-4 h-4" strokeWidth={2} />
                  </button>
                </div>
              )}

              {/* Text / Caption */}
              {messageData?.message && (
                <p className="text-sm sm:text-[15px] leading-relaxed break-words whitespace-pre-wrap">
                  {messageData.message}
                </p>
              )}
            </div>
          )}

          {/* Metadata Footer: Edited + Time + Read Receipt */}
          <div
            className={`flex items-center justify-end gap-1.5 mt-1 text-[10px] tabular-nums ${
              isDeleted
                ? "text-[var(--text-muted)]"
                : isOwn
                ? "opacity-80"
                : "text-[var(--text-secondary)]"
            }`}
          >
            {messageData?.isEdited && !isDeleted && <span>(edited)</span>}
            {time && <span>{time}</span>}
            {renderStatusTicks()}
          </div>
        </div>

        {/* Hover / Tap Action Bar + Context Menu */}
        {msgId && (
          <div
            ref={menuContainerRef}
            className={`relative flex items-center gap-0.5 shrink-0 transition-opacity ${
              showOptionsMenu || showEmojiPicker || isDeleting
                ? "opacity-100"
                : "opacity-100 sm:opacity-0 sm:group-hover:opacity-100 focus-within:opacity-100"
            }`}
          >
            {!isDeleted && (
              <>
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={() => {
                    setShowOptionsMenu(false);
                    setShowEmojiPicker((v) => {
                      const next = !v;
                      if (next) setOpenMenuDownward(computeMenuDirection());
                      return next;
                    });
                  }}
                  title="React with emoji"
                  aria-label="React with emoji"
                  className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--color-primary)] hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-50"
                >
                  <SmilePlus className="w-3.5 h-3.5" strokeWidth={1.8} />
                </button>

                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={() => onPin(msgId)}
                  title={messageData?.isPinned ? "Unpin message" : "Pin message"}
                  aria-label={messageData?.isPinned ? "Unpin message" : "Pin message"}
                  className={`p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-50 ${
                    messageData?.isPinned
                      ? "text-[var(--color-primary)]"
                      : "text-[var(--text-secondary)] hover:text-[var(--color-primary)]"
                  }`}
                >
                  <Pin className="w-3.5 h-3.5" strokeWidth={1.8} />
                </button>

                {isOwn && type === "text" && (
                  <button
                    type="button"
                    disabled={isDeleting}
                    onClick={() => {
                      setShowOptionsMenu(false);
                      setEditValue(messageData?.message || "");
                      setIsEditing(true);
                    }}
                    title="Edit message"
                    aria-label="Edit message"
                    className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-50"
                  >
                    <Pencil className="w-3.5 h-3.5" strokeWidth={1.8} />
                  </button>
                )}
              </>
            )}

            {/* Message Options / Deletion Context Menu Trigger */}
            <button
              ref={triggerBtnRef}
              type="button"
              disabled={isDeleting}
              onClick={() => {
                setShowEmojiPicker(false);
                setShowOptionsMenu((v) => {
                  const next = !v;
                  if (next) setOpenMenuDownward(computeMenuDirection());
                  return next;
                });
              }}
              title="Message options"
              aria-label="Message options"
              aria-haspopup="menu"
              aria-expanded={showOptionsMenu}
              className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-50"
            >
              {isDeleting ? (
                <span className="block w-3.5 h-3.5 rounded-full border-2 border-current/30 border-t-current animate-spin" />
              ) : (
                <MoreVertical className="w-3.5 h-3.5" strokeWidth={1.8} />
              )}
            </button>

            {/* Quick Emoji Reaction Picker Popover */}
            {showEmojiPicker && !isDeleted && (
              <div
                className={`absolute ${
                  openMenuDownward ? "top-8" : "bottom-8"
                } z-30 flex items-center gap-1 px-2 py-1.5 rounded-full surface-panel ${
                  isOwn ? "right-0" : "left-0"
                }`}
              >
                {QUICK_EMOJIS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => {
                      onReact(msgId, emoji);
                      setShowEmojiPicker(false);
                    }}
                    className="w-7 h-7 rounded-full hover:bg-[var(--bg-hover)] flex-center text-base transition-transform hover:scale-115 cursor-pointer"
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            )}

            {/* Message Deletion Context Menu Popover */}
            {showOptionsMenu && (
              <div
                ref={menuRef}
                role="menu"
                aria-label="Message actions"
                onKeyDown={(e) => {
                  const items = Array.from(
                    menuRef.current?.querySelectorAll('[role="menuitem"]') || []
                  );
                  if (!items.length) return;
                  const idx = items.indexOf(document.activeElement);
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    items[(idx + 1) % items.length]?.focus();
                  } else if (e.key === "ArrowUp") {
                    e.preventDefault();
                    items[(idx - 1 + items.length) % items.length]?.focus();
                  } else if (e.key === "Escape") {
                    e.preventDefault();
                    setShowOptionsMenu(false);
                    triggerBtnRef.current?.focus();
                  }
                }}
                className={`absolute ${
                  openMenuDownward ? "top-8" : "bottom-8"
                } z-50 min-w-[180px] rounded-xl surface-panel py-1.5 animate-fade-in-scale ${
                  isOwn ? "right-0" : "left-0"
                }`}
              >
                <button
                  type="button"
                  role="menuitem"
                  disabled={isDeleting}
                  onClick={handleDeleteForMeClick}
                  className="w-full px-3 py-2 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Trash2 className="w-3.5 h-3.5 text-[var(--text-secondary)] shrink-0" strokeWidth={1.8} />
                  <span>Delete for me</span>
                </button>

                {canDeleteForEveryone && (
                  <button
                    type="button"
                    role="menuitem"
                    disabled={isDeleting}
                    onClick={handleDeleteForEveryoneClick}
                    className="w-full px-3 py-2 text-left text-xs font-medium text-[var(--color-danger)] hover:bg-[var(--color-danger-soft)] flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <Ban className="w-3.5 h-3.5 shrink-0" strokeWidth={1.8} />
                    <span>Delete for everyone</span>
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Reaction Pills */}
      {reactionBuckets.length > 0 && !isDeleted && (
        <div className={`flex flex-wrap gap-1 mt-1 ${isOwn ? "justify-end" : "justify-start"}`}>
          {reactionBuckets.map((bucket) => (
            <button
              key={bucket.emoji}
              type="button"
              onClick={() => msgId && onReact(msgId, bucket.emoji)}
              title="Toggle reaction"
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs border transition-colors cursor-pointer ${
                bucket.userReacted
                  ? "bg-[var(--color-accent-soft)] border-[var(--color-primary)]/40 text-[var(--text-primary)]"
                  : "bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]"
              }`}
            >
              <span>{bucket.emoji}</span>
              <span className="text-[11px] font-medium tabular-nums">{bucket.count}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

export default MessageBubble;
