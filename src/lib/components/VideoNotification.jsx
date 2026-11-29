import { User as UserIcon, Phone, PhoneOff, AlertCircle } from "lucide-react";

const VideoNotification = ({
  onCall,
  calling,
  callingUser,
  handleJoinCall,
  cancelCallNotification,
  user,
  user2,
  onlineUsers,
  isAcceptingCall = false,
  mediaError = "",
}) => {
  return calling && !onCall && callingUser ? (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Incoming video call"
      className="fixed inset-0 z-50 bg-[var(--bg-overlay)] flex-center p-4"
    >
      <div className="surface-panel rounded-2xl p-7 sm:p-8 w-full max-w-sm flex-center flex-col gap-5 text-center animate-fade-in-scale">
        <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[var(--color-success-soft)] text-[var(--color-success)] text-xs font-semibold uppercase tracking-wider">
          <span className="w-2 h-2 rounded-full bg-[var(--color-success)] animate-ping" />
          {isAcceptingCall ? "Connecting..." : "Incoming Video Call"}
        </span>

        {/* Pulsing Avatar */}
        <div className="relative flex-center my-2">
          <span className="absolute w-28 h-28 rounded-full border border-[var(--color-success)]/45 animate-ring-pulse" />
          <span className="absolute w-24 h-24 rounded-full border border-[var(--color-primary)]/35 animate-ring-pulse" />
          {callingUser?.userDetails?.image ? (
            <img
              className="relative z-10 w-20 h-20 rounded-full object-cover ring-2 ring-[var(--color-success)]"
              src={callingUser.userDetails.image}
              alt="Caller avatar"
            />
          ) : (
            <div className="relative z-10 w-20 h-20 rounded-full bg-[var(--bg-secondary)] border border-[var(--border-strong)] flex-center text-[var(--text-primary)] ring-2 ring-[var(--color-success)]">
              <UserIcon className="w-8 h-8" strokeWidth={1.6} />
            </div>
          )}
        </div>

        <div className="space-y-1 max-w-full">
          <p className="text-xl font-semibold text-[var(--text-primary)] truncate">
            {callingUser?.userDetails?.name || callingUser?.userDetails?.username}
          </p>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)] truncate">
            @{callingUser?.userDetails?.username}
          </p>
        </div>

        {mediaError && (
          <div
            role="alert"
            className="w-full flex items-start gap-2 px-3 py-2.5 rounded-xl bg-[var(--color-danger-soft)] border border-[var(--color-danger)]/30 text-[var(--color-danger)] text-xs text-left"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={2} />
            <span>{mediaError}</span>
          </div>
        )}

        <div className="flex items-center justify-center gap-6 pt-2 w-full">
          <div className="flex flex-col items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                cancelCallNotification({ user, user2: callingUser, reason: "declined" })
              }
              title="Decline call"
              aria-label="Decline call"
              className="w-14 h-14 flex-center cursor-pointer bg-[var(--color-danger)] hover:opacity-90 text-[#FFFAF6] rounded-full transition-transform active:scale-95"
            >
              <PhoneOff className="w-5 h-5" strokeWidth={2} />
            </button>
            <span className="text-xs text-[var(--text-secondary)] font-medium">Decline</span>
          </div>

          <div className="flex flex-col items-center gap-1.5">
            <button
              type="button"
              disabled={isAcceptingCall}
              onClick={handleJoinCall}
              title={isAcceptingCall ? "Joining call..." : "Accept call"}
              aria-label="Accept call"
              className={`w-14 h-14 flex-center text-[#FFFAF6] rounded-full transition-transform ${
                isAcceptingCall
                  ? "bg-[var(--color-success)]/60 cursor-not-allowed opacity-70"
                  : "cursor-pointer bg-[var(--color-success)] hover:opacity-90 active:scale-95"
              }`}
            >
              {isAcceptingCall ? (
                <span className="w-5 h-5 rounded-full border-2 border-current/35 border-t-current animate-spin" />
              ) : (
                <Phone className="w-5 h-5" strokeWidth={2} />
              )}
            </button>
            <span className="text-xs text-[var(--text-secondary)] font-medium">
              {isAcceptingCall ? "Joining..." : "Accept"}
            </span>
          </div>
        </div>
      </div>
    </div>
  ) : calling && !callingUser && !onCall ? (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Outgoing video call"
      className="fixed inset-0 z-50 bg-[var(--bg-overlay)] flex-center p-4"
    >
      <div className="surface-panel rounded-2xl p-7 sm:p-8 w-full max-w-sm flex-center flex-col gap-5 text-center animate-fade-in-scale">
        <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[var(--color-accent-soft)] text-[var(--color-primary)] text-xs font-semibold uppercase tracking-wider">
          <span className="w-2 h-2 rounded-full bg-[var(--color-primary)] animate-pulse" />
          Calling...
        </span>

        <div className="relative flex-center my-2">
          <span className="absolute w-28 h-28 rounded-full border border-[var(--color-primary)]/40 animate-ring-pulse" />
          {user2?.image || user2?.pic ? (
            <img
              className="relative z-10 w-20 h-20 rounded-full object-cover ring-2 ring-[var(--color-primary)]"
              src={user2.image || user2.pic}
              alt="Recipient avatar"
            />
          ) : (
            <div className="relative z-10 w-20 h-20 rounded-full bg-[var(--bg-secondary)] border border-[var(--border-strong)] flex-center text-[var(--text-primary)] ring-2 ring-[var(--color-primary)]">
              <UserIcon className="w-8 h-8" strokeWidth={1.6} />
            </div>
          )}
        </div>

        <div className="space-y-1 w-full">
          <p className="text-lg font-semibold text-[var(--text-primary)] truncate">
            {user2?.name || user2?.username || "Connecting"}
          </p>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)] truncate">
            @{user2?.username}
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            const matchedOnline = (onlineUsers || []).find(
              (onlineUser) => onlineUser?.mongodbId?.toString() === user2?._id?.toString()
            );
            const target = matchedOnline
              ? { ...user2, ...matchedOnline, _id: user2?._id }
              : user2;
            cancelCallNotification({ user, user2: target, reason: "cancelled" });
          }}
          className="mt-1 inline-flex items-center gap-2 px-6 py-2.5 cursor-pointer text-sm font-medium bg-[var(--color-danger)] hover:opacity-90 text-[#FFFAF6] rounded-full transition-transform active:scale-95"
        >
          <PhoneOff className="w-4 h-4" strokeWidth={2} />
          <span>Cancel Call</span>
        </button>
      </div>
    </div>
  ) : null;
};

export default VideoNotification;
