import { useCallback, useEffect, useRef, useState } from "react";
import {
  X,
  UserPlus,
  UserCheck,
  UserMinus,
  Clock,
  MessageCircle,
  Video,
  Check,
  AlertCircle,
} from "lucide-react";
import { apiClient, formatTimeAgoOrClock } from "../../utils/api";
import { useAuthContext } from "../../context/AuthContext";
import { socket } from "../../server";
import SafeAvatar from "./SafeAvatar";

const UserProfileModal = ({ userId, onClose }) => {
  const {
    user: currentUser,
    connections,
    incomingRequests,
    outgoingRequests,
    setUser2,
    setCalling,
    refreshConnections,
    refreshStories,
    showToast,
  } = useAuthContext();

  const [profileData, setProfileData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [acting, setActing] = useState(false);
  const [error, setError] = useState("");
  const currentStatusRef = useRef("none");
  const actingRef = useRef(false);

  useEffect(() => {
    currentStatusRef.current = profileData?.connectionStatus || "none";
  }, [profileData?.connectionStatus]);

  const fetchProfile = useCallback(async (silent = false) => {
    if (!userId) return;
    if (!silent) setLoading(true);
    setError("");
    try {
      const res = await apiClient.get(`/api/v1/connections/profile/${userId}`);
      setProfileData(res?.data?.data || null);
    } catch (err) {
      setError(err?.response?.data?.message || "Could not load profile.");
    } finally {
      if (!silent) setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    fetchProfile(false);
  }, [fetchProfile]);

  // Keep profile connection status & online/lastSeen synced in real time while modal is open
  useEffect(() => {
    if (!userId) return;
    const uidStr = userId.toString();
    const matchedConn = connections.find((c) => c.user?._id?.toString() === uidStr);
    const matchedIncoming = incomingRequests.find((r) => r.user?._id?.toString() === uidStr);
    const matchedOutgoing = outgoingRequests.find((r) => r.user?._id?.toString() === uidStr);

    if (matchedConn) {
      setProfileData((prev) =>
        prev
          ? {
              ...prev,
              connectionStatus: "connected",
              connectionId: matchedConn.connectionId,
              user: { ...prev.user, ...matchedConn.user },
            }
          : prev
      );
    } else if (matchedIncoming) {
      setProfileData((prev) =>
        prev
          ? {
              ...prev,
              connectionStatus: "pending_received",
              connectionId: matchedIncoming.connectionId,
            }
          : prev
      );
    } else if (matchedOutgoing) {
      setProfileData((prev) =>
        prev
          ? {
              ...prev,
              connectionStatus: "pending_sent",
              connectionId: matchedOutgoing.connectionId,
            }
          : prev
      );
    } else if (currentStatusRef.current !== "self" && currentStatusRef.current !== "none") {
      fetchProfile(true);
    }
  }, [userId, connections, incomingRequests, outgoingRequests, fetchProfile]);

  if (!userId) return null;

  const targetUser = profileData?.user;
  const status = profileData?.connectionStatus || "none";
  const connectionId = profileData?.connectionId;

  const handleSendRequest = async () => {
    if (actingRef.current || !userId) return;
    actingRef.current = true;
    setActing(true);
    setError("");
    try {
      const res = await apiClient.post(`/api/v1/connections/request/${userId}`);
      const nextStatus = res?.data?.data?.connectionStatus || "pending_sent";
      const nextConn = res?.data?.data?.connection;
      setProfileData((prev) =>
        prev
          ? {
              ...prev,
              connectionStatus: nextStatus,
              connectionId: nextConn?._id || prev.connectionId,
            }
          : prev
      );
      await fetchProfile(true);
      refreshConnections();
      if (nextStatus === "connected") {
        refreshStories();
        showToast(`You are now connected with ${targetUser?.username || "this user"}`);
      } else {
        showToast(`Connection request sent to ${targetUser?.username || "user"}`);
      }
    } catch (err) {
      const msg = err?.response?.data?.message || "Failed to send connection request.";
      setError(msg);
      showToast(msg, "error");
    } finally {
      actingRef.current = false;
      setActing(false);
    }
  };

  const handleAccept = async () => {
    if (actingRef.current || !connectionId) return;
    actingRef.current = true;
    setActing(true);
    setError("");
    try {
      await apiClient.post(`/api/v1/connections/${connectionId}/accept`);
      await fetchProfile(true);
      refreshConnections();
      refreshStories();
      showToast(`Connected with ${targetUser?.username || "user"}`);
    } catch (err) {
      const msg = err?.response?.data?.message || "Failed to accept request.";
      setError(msg);
      showToast(msg, "error");
    } finally {
      actingRef.current = false;
      setActing(false);
    }
  };

  const handleReject = async () => {
    if (actingRef.current || !connectionId) return;
    actingRef.current = true;
    setActing(true);
    setError("");
    try {
      await apiClient.post(`/api/v1/connections/${connectionId}/reject`);
      await fetchProfile(true);
      refreshConnections();
      showToast("Connection request declined");
    } catch (err) {
      const msg = err?.response?.data?.message || "Failed to reject request.";
      setError(msg);
      showToast(msg, "error");
    } finally {
      actingRef.current = false;
      setActing(false);
    }
  };

  const handleCancel = async () => {
    if (actingRef.current || !connectionId) return;
    actingRef.current = true;
    setActing(true);
    setError("");
    try {
      await apiClient.delete(`/api/v1/connections/${connectionId}/cancel`);
      setProfileData((prev) =>
        prev ? { ...prev, connectionStatus: "none", connectionId: null } : prev
      );
      await fetchProfile(true);
      refreshConnections();
      showToast("Connection request cancelled");
    } catch (err) {
      const msg = err?.response?.data?.message || "Failed to cancel request.";
      setError(msg);
      showToast(msg, "error");
    } finally {
      actingRef.current = false;
      setActing(false);
    }
  };

  const handleRemoveConnection = async () => {
    if (actingRef.current || !connectionId) return;
    actingRef.current = true;
    setActing(true);
    setError("");
    try {
      await apiClient.delete(`/api/v1/connections/${connectionId}`);
      await fetchProfile(true);
      refreshConnections();
      refreshStories();
      showToast(`Removed ${targetUser?.username || "user"} from connections`);
      onClose();
    } catch (err) {
      const msg = err?.response?.data?.message || "Failed to remove connection.";
      setError(msg);
      showToast(msg, "error");
    } finally {
      actingRef.current = false;
      setActing(false);
    }
  };

  const openChatWithUser = () => {
    if (!targetUser) return;
    setUser2({
      _id: targetUser._id,
      username: targetUser.username,
      name: targetUser.name || "",
      email: targetUser.email || "",
      image: targetUser.pic || "",
      connectionId,
      isOnline: targetUser.isOnline,
      lastSeen: targetUser.lastSeen,
    });
    onClose();
  };

  const startVideoCall = () => {
    if (!targetUser || !currentUser) return;
    const chatTarget = {
      _id: targetUser._id,
      username: targetUser.username,
      name: targetUser.name || "",
      email: targetUser.email || "",
      image: targetUser.pic || "",
    };
    setUser2(chatTarget);
    socket.emit("new-video-call", { user: currentUser, user2: chatTarget });
    setCalling(true);
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="User profile"
      className="fixed inset-0 z-50 bg-[var(--bg-overlay)] flex-center p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="surface-panel rounded-2xl w-full max-w-sm p-6 space-y-5 animate-fade-in-scale"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-base font-semibold text-[var(--text-primary)]">Profile</h3>
          <button
            type="button"
            onClick={onClose}
            title="Close"
            aria-label="Close profile"
            className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 px-3 py-2 rounded-xl bg-[var(--color-danger-soft)] border border-[var(--color-danger)]/30 text-[var(--color-danger)] text-xs"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {loading ? (
          <div className="space-y-4 py-4">
            <div className="w-20 h-20 rounded-full mx-auto skeleton-shimmer" />
            <div className="h-5 w-40 mx-auto rounded-lg skeleton-shimmer" />
            <div className="h-4 w-56 mx-auto rounded-lg skeleton-shimmer" />
          </div>
        ) : targetUser ? (
          <div className="flex flex-col items-center text-center space-y-4">
            <div className="relative">
              <div className="w-22 h-22 rounded-full overflow-hidden border border-[var(--border-strong)] bg-[var(--bg-secondary)] flex-center">
                <SafeAvatar
                  src={targetUser.pic}
                  alt={targetUser.username}
                  className="w-full h-full object-cover"
                  iconClassName="w-9 h-9 text-[var(--text-muted)]"
                />
              </div>
              {status === "connected" && (
                <span
                  title={targetUser.isOnline ? "Online" : "Offline"}
                  className={`absolute bottom-1 right-1 w-3.5 h-3.5 rounded-full ring-2 ring-[var(--bg-modal)] ${
                    targetUser.isOnline
                      ? "bg-[var(--color-success)]"
                      : "bg-[var(--text-muted)]"
                  }`}
                />
              )}
            </div>

            <div className="space-y-1 w-full">
              <h4 className="text-lg font-semibold text-[var(--text-primary)] truncate">
                {targetUser.name || targetUser.username}
              </h4>
              <p className="text-xs font-medium text-[var(--color-primary)] truncate">
                @{targetUser.username}
              </p>
              {status === "connected" && targetUser.email && (
                <p className="text-xs text-[var(--text-secondary)] truncate">
                  {targetUser.email}
                </p>
              )}
              {targetUser.bio && (
                <p className="text-xs text-[var(--text-secondary)] pt-1 leading-relaxed">
                  {targetUser.bio}
                </p>
              )}
            </div>

            {status === "connected" && (
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--color-success-soft)] text-[var(--color-success)] text-xs font-medium">
                <UserCheck className="w-3.5 h-3.5" />
                <span>
                  Connected ·{" "}
                  {targetUser.isOnline
                    ? "Online now"
                    : targetUser.lastSeen
                    ? `Last seen ${formatTimeAgoOrClock(targetUser.lastSeen)}`
                    : "Offline"}
                </span>
              </div>
            )}

            {/* Contextual Action Buttons */}
            <div className="w-full pt-2 space-y-2">
              {status === "none" && (
                <button
                  type="button"
                  disabled={acting}
                  onClick={handleSendRequest}
                  aria-label={`Connect with ${targetUser.username}`}
                  title="Send connection request"
                  className="w-full py-2.5 px-4 rounded-xl btn-primary text-sm font-medium flex-center gap-2 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {acting ? (
                    <span className="w-4 h-4 rounded-full border-2 border-current/30 border-t-current animate-spin" />
                  ) : (
                    <UserPlus className="w-4 h-4" />
                  )}
                  <span>{acting ? "Sending..." : "Connect"}</span>
                </button>
              )}

              {status === "pending_sent" && (
                <button
                  type="button"
                  disabled={acting}
                  onClick={handleCancel}
                  title="Click to cancel sent connection request"
                  aria-label="Cancel sent connection request"
                  className="w-full py-2.5 px-4 rounded-xl btn-secondary hover:border-[var(--color-danger)] hover:text-[var(--color-danger)] text-sm font-medium flex-center gap-2 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {acting ? (
                    <span className="w-4 h-4 rounded-full border-2 border-current/30 border-t-current animate-spin" />
                  ) : (
                    <Clock className="w-4 h-4 text-[var(--color-warning)]" />
                  )}
                  <span>{acting ? "Cancelling..." : "Request Sent"}</span>
                </button>
              )}

              {status === "pending_received" && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={acting}
                    onClick={handleAccept}
                    aria-label="Accept connection request"
                    className="flex-1 py-2.5 px-4 rounded-xl bg-[var(--color-success)] hover:opacity-90 text-[#FFFAF6] text-sm font-medium flex-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    <Check className="w-4 h-4" />
                    <span>{acting ? "Accepting..." : "Accept Request"}</span>
                  </button>
                  <button
                    type="button"
                    disabled={acting}
                    onClick={handleReject}
                    aria-label="Reject connection request"
                    className="py-2.5 px-4 rounded-xl btn-secondary hover:border-[var(--color-danger)] hover:text-[var(--color-danger)] text-sm font-medium cursor-pointer disabled:opacity-60"
                  >
                    Reject
                  </button>
                </div>
              )}

              {status === "connected" && (
                <>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={openChatWithUser}
                      className="py-2.5 px-3 rounded-xl btn-primary text-xs sm:text-sm font-medium flex-center gap-1.5 cursor-pointer"
                    >
                      <MessageCircle className="w-4 h-4" />
                      <span>Message</span>
                    </button>
                    <button
                      type="button"
                      onClick={startVideoCall}
                      className="py-2.5 px-3 rounded-xl btn-secondary text-xs sm:text-sm font-medium flex-center gap-1.5 cursor-pointer"
                    >
                      <Video className="w-4 h-4 text-[var(--color-primary)]" />
                      <span>Video Call</span>
                    </button>
                  </div>
                  <button
                    type="button"
                    disabled={acting}
                    onClick={handleRemoveConnection}
                    className="w-full py-2 px-4 rounded-xl bg-[var(--color-danger-soft)] hover:opacity-90 border border-[var(--color-danger)]/25 text-[var(--color-danger)] text-xs font-medium flex-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    <UserMinus className="w-3.5 h-3.5" />
                    <span>{acting ? "Removing..." : "Remove Connection"}</span>
                  </button>
                </>
              )}

              {status === "self" && (
                <div className="py-2 px-3 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-secondary)]">
                  This is your public profile preview
                </div>
              )}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
};

export default UserProfileModal;
