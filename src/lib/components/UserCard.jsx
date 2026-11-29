import { User as UserIcon, Video, UserMinus, MessageCircle } from "lucide-react";
import { useAuthContext } from "../../context/AuthContext";
import SafeAvatar from "./SafeAvatar";
import { formatTimeAgoOrClock } from "../../utils/api";

const UserCard = ({
  user,
  isOnline = false,
  lastSeen = null,
  onVideoCall,
  onOpenProfile,
  onRemoveConnection,
  showExplicitActions = false,
}) => {
  const { setUser2, user2, setOnlineUsers, setUnreadCounts } = useAuthContext();
  const isActive = user2?._id?.toString() === user?._id?.toString();

  const handleSelect = () => {
    setUser2(user);
    const uid = user?._id?.toString();
    if (uid) {
      setUnreadCounts((prev) => {
        if (!prev[uid]) return prev;
        const copy = { ...prev };
        delete copy[uid];
        return copy;
      });
    }
    setOnlineUsers((prev) =>
      prev.map((prevOnlineUser) =>
        prevOnlineUser?.mongodbId?.toString() === uid
          ? { ...prevOnlineUser, unreadMessages: 0 }
          : prevOnlineUser
      )
    );
  };

  return (
    <div
      onClick={handleSelect}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          handleSelect();
        }
      }}
      className={`group w-full text-left relative py-2.5 px-3 rounded-xl gap-3 cursor-pointer transition-colors duration-150 flex items-center ${
        isActive
          ? "bg-[var(--bg-active)] border border-[var(--border-strong)]"
          : "border border-transparent hover:bg-[var(--bg-hover)]"
      }`}
    >
      {isActive && (
        <span className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-6 rounded-r-full bg-[var(--color-primary)]" />
      )}

      {/* Avatar + online/offline dot */}
      <div className="relative shrink-0">
        <div
          className={`w-10 h-10 rounded-full overflow-hidden flex-center border ${
            isActive
              ? "border-[var(--color-primary)] bg-[var(--bg-surface)]"
              : "border-[var(--border-subtle)] bg-[var(--bg-surface)]"
          }`}
        >
          <SafeAvatar
            src={user?.image || user?.pic}
            alt={user?.username || "user-pic"}
            className="w-full h-full object-cover"
            fallback={
              <UserIcon className="w-4 h-4 text-[var(--text-secondary)]" strokeWidth={1.8} />
            }
          />
        </div>
        <span
          title={isOnline ? "Online" : "Offline"}
          className={`absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full ring-2 ring-[var(--bg-sidebar)] ${
            isOnline ? "bg-[var(--color-success)]" : "bg-[var(--text-muted)]"
          }`}
        />
      </div>

      {/* User Info */}
      <div className="flex-1 min-w-0">
        <h3 className="text-sm font-medium truncate text-[var(--text-primary)]">
          {user?.name ? user.name : user?.username}
          {user?.name && (
            <span className="ml-1.5 text-[11px] font-normal text-[var(--text-secondary)]">
              @{user.username}
            </span>
          )}
        </h3>
        <p
          className={`text-xs truncate mt-0.5 ${
            isOnline ? "text-[var(--color-success)] font-medium" : "text-[var(--text-secondary)]"
          }`}
        >
          {isOnline
            ? "Online"
            : lastSeen
            ? `Last seen ${formatTimeAgoOrClock(lastSeen)}`
            : "Offline"}
        </p>
      </div>

      {/* Right-aligned Unread Badge + Quick Actions (vertically centered with icons) */}
      <div className="flex items-center gap-1 shrink-0">
        <div
          className={`items-center gap-0.5 ${
            showExplicitActions ? "flex" : "flex sm:hidden sm:group-hover:flex"
          }`}
        >
          {showExplicitActions && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleSelect();
              }}
              title={`Message ${user?.username}`}
              aria-label={`Message ${user?.username}`}
              className="w-7 h-7 flex-center rounded-lg text-[var(--text-secondary)] hover:text-[var(--color-primary)] hover:bg-[var(--bg-surface)] cursor-pointer transition-colors"
            >
              <MessageCircle className="w-3.5 h-3.5" strokeWidth={1.8} />
            </button>
          )}
          {onVideoCall && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onVideoCall(user);
              }}
              title={`Video call ${user?.username}`}
              aria-label={`Video call ${user?.username}`}
              className="w-7 h-7 flex-center rounded-lg text-[var(--text-secondary)] hover:text-[var(--color-primary)] hover:bg-[var(--bg-surface)] cursor-pointer transition-colors"
            >
              <Video className="w-3.5 h-3.5" strokeWidth={1.8} />
            </button>
          )}
          {onOpenProfile && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenProfile(user?._id);
              }}
              title={`View ${user?.username}'s profile`}
              aria-label={`View ${user?.username}'s profile`}
              className="w-7 h-7 flex-center rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)] cursor-pointer transition-colors"
            >
              <UserIcon className="w-3.5 h-3.5" strokeWidth={1.8} />
            </button>
          )}
          {onRemoveConnection && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onRemoveConnection(user);
              }}
              title={`Remove ${user?.username} from connections`}
              aria-label={`Remove ${user?.username} from connections`}
              className="w-7 h-7 flex-center rounded-lg text-[var(--text-secondary)] hover:text-[var(--color-danger)] hover:bg-[var(--color-danger-soft)] cursor-pointer transition-colors"
            >
              <UserMinus className="w-3.5 h-3.5" strokeWidth={1.8} />
            </button>
          )}
        </div>

        {user?.unreadMessages > 0 && (
          <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-[var(--color-primary)] text-[var(--text-on-primary)] font-semibold text-[11px] leading-none tabular-nums">
            {user.unreadMessages}
          </span>
        )}
      </div>
    </div>
  );
};

export default UserCard;
