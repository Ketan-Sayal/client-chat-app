import { useState, useEffect, useCallback } from "react";
import { X, Search, Calendar, User as UserIcon, MessageSquare } from "lucide-react";
import { apiClient, formatTimeAgoOrClock } from "../../utils/api";
import { useAuthContext } from "../../context/AuthContext";
import { socket } from "../../server";

const SearchMessagesModal = ({ onClose, initialUser2Id = "", initialGroupId = "" }) => {
  const { user, allUsers, groups, setUser2, setSelectedGroup } = useAuthContext();
  const [query, setQuery] = useState("");
  const [senderId, setSenderId] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);

  const runSearch = useCallback(async () => {
    setLoading(true);
    try {
      const params = {};
      if (query.trim()) params.q = query.trim();
      if (initialUser2Id) params.user2Id = initialUser2Id;
      if (initialGroupId) params.groupId = initialGroupId;
      if (senderId) params.senderId = senderId;
      if (startDate) params.startDate = startDate;
      if (endDate) params.endDate = endDate;

      const res = await apiClient.get("/api/v1/messages/search", { params });
      setResults(res?.data?.data?.messages || []);
    } catch (err) {
      console.log("Search error:", err?.message);
    } finally {
      setLoading(false);
    }
  }, [query, initialUser2Id, initialGroupId, senderId, startDate, endDate]);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (query.trim() || senderId || startDate || endDate) {
        runSearch();
      } else {
        setResults([]);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [query, senderId, startDate, endDate, runSearch]);

  // Remove deleted messages immediately if deleted while search modal is open
  useEffect(() => {
    const removeById = (targetId) => {
      if (!targetId) return;
      const tid = targetId.toString();
      setResults((prev) => prev.filter((m) => m._id?.toString() !== tid));
    };
    const onGlobalDeleted = ({ message, messageId }) => {
      removeById(messageId || message?._id);
    };
    const onForMeDeleted = ({ messageId }) => {
      removeById(messageId);
    };
    socket.on("message-deleted", onGlobalDeleted);
    socket.on("message:deleted:for-me", onForMeDeleted);
    return () => {
      socket.off("message-deleted", onGlobalDeleted);
      socket.off("message:deleted:for-me", onForMeDeleted);
    };
  }, []);

  const handleOpenResult = (msg) => {
    if (msg.group?._id) {
      const targetGroup = groups.find((g) => g._id === msg.group._id) || msg.group;
      setSelectedGroup(targetGroup);
    } else {
      const senderIsMe = msg.user?._id === user?._id;
      const partner = senderIsMe ? msg.user2 : msg.user;
      if (partner?._id) {
        setUser2({
          _id: partner._id,
          username: partner.username,
          name: partner.name || "",
          email: partner.email,
          image: partner.pic,
        });
      }
    }
    onClose();
  };

  const senderOptions = [
    ...(user ? [{ _id: user._id, username: `${user.username} (You)` }] : []),
    ...allUsers,
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Search messages"
      onClick={onClose}
      className="fixed inset-0 z-50 bg-[var(--bg-overlay)] flex-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="surface-panel rounded-2xl w-full max-w-xl p-6 space-y-4 max-h-[88dvh] flex flex-col animate-fade-in-scale"
      >
        <div className="flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <Search className="w-5 h-5 text-[var(--color-primary)]" strokeWidth={1.8} />
            <h3 className="text-base font-semibold text-[var(--text-primary)]">
              {initialUser2Id || initialGroupId ? "Search in Conversation" : "Search All Messages"}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            title="Close"
            aria-label="Close search"
            className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search & Filters */}
        <div className="space-y-2.5 shrink-0">
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              type="text"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search keywords or file names..."
              className="w-full input-field rounded-xl pl-10 pr-4 py-2.5 text-sm"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div className="relative">
              <UserIcon className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none" />
              <select
                value={senderId}
                onChange={(e) => setSenderId(e.target.value)}
                aria-label="Filter by sender"
                className="w-full input-field rounded-xl pl-8 pr-3 py-2 text-xs"
              >
                <option value="">All senders</option>
                {senderOptions.map((u) => (
                  <option key={u._id} value={u._id}>
                    {u.username}
                  </option>
                ))}
              </select>
            </div>

            <div className="relative">
              <Calendar className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none" />
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                aria-label="Start date"
                className="w-full input-field rounded-xl pl-8 pr-2 py-2 text-xs"
              />
            </div>

            <div className="relative">
              <Calendar className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none" />
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                aria-label="End date"
                className="w-full input-field rounded-xl pl-8 pr-2 py-2 text-xs"
              />
            </div>
          </div>
        </div>

        {/* Results */}
        <div className="flex-1 min-h-[180px] overflow-y-auto scrollbar space-y-2 pr-1">
          {loading ? (
            <div className="space-y-2">
              <div className="h-14 rounded-xl skeleton-shimmer" />
              <div className="h-14 rounded-xl skeleton-shimmer" />
            </div>
          ) : results.length > 0 ? (
            results.map((msg) => {
              const contextLabel = msg.group?.name
                ? `Group: ${msg.group.name}`
                : msg.user?._id === user?._id
                ? `To ${msg.user2?.username || "User"}`
                : `From ${msg.user?.username || "User"}`;
              return (
                <button
                  key={msg._id}
                  type="button"
                  onClick={() => handleOpenResult(msg)}
                  className="w-full text-left p-3 rounded-xl bg-[var(--bg-secondary)] hover:border-[var(--color-primary)]/50 border border-[var(--border-subtle)] transition-colors cursor-pointer space-y-1"
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--text-secondary)]">
                    <span className="font-semibold text-[var(--color-primary)] truncate">
                      {msg.user?.username} · {contextLabel}
                    </span>
                    <span className="shrink-0">
                      {new Date(msg.createdAt).toLocaleDateString()} {formatTimeAgoOrClock(msg.createdAt)}
                    </span>
                  </div>
                  <p className="text-sm text-[var(--text-primary)] line-clamp-2">
                    {msg.message || msg.attachment?.fileName || `[${msg.messageType}]`}
                  </p>
                </button>
              );
            })
          ) : (
            <div className="h-full flex-center flex-col gap-2 py-10 text-center">
              <MessageSquare className="w-6 h-6 text-[var(--text-muted)]" strokeWidth={1.6} />
              <p className="text-xs text-[var(--text-secondary)]">
                {query || senderId || startDate || endDate
                  ? "No matching messages found."
                  : "Type a keyword or pick a sender/date filter to search."}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default SearchMessagesModal;
