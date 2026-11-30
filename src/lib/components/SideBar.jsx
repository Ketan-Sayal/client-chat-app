import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Video,
  Search,
  X,
  Users,
  UsersRound,
  UserPlus,
  UserCheck,
  Clock,
  Bell,
  Settings,
  Sun,
  Moon,
  Plus,
  Check,
  MessageCircle,
  AlertCircle,
  User as UserIcon,
} from "lucide-react";
import { useAuthContext } from "../../context/AuthContext";
import UserCard from "./UserCard";
import StoriesBar from "./StoriesBar";
import CreateGroupModal from "./CreateGroupModal";
import ProfileSettingsModal from "./ProfileSettingsModal";
import SearchMessagesModal from "./SearchMessagesModal";
import UserProfileModal from "./UserProfileModal";
import SafeAvatar from "./SafeAvatar";
import PaginationControls from "./PaginationControls";
import { apiClient, formatTimeAgoOrClock } from "../../utils/api";
import { socket } from "../../server";

const CONTACTS_PAGE_SIZE = 12;
const DISCOVER_PAGE_SIZE = 15;
const REQUESTS_PAGE_SIZE = 10;

const SideBar = ({ onlineUsers, user }) => {
  const {
    isConnected,
    connections,
    incomingRequests,
    outgoingRequests,
    unreadCounts,
    notifications,
    markAllNotificationsRead,
    clearNotifications,
    refreshConnections,
    refreshStories,
    groups,
    refreshGroups,
    selectedGroup,
    setSelectedGroup,
    setUser2,
    setCalling,
    theme,
    toggleTheme,
    showToast,
  } = useAuthContext();

  const [search, setSearch] = useState("");
  const [activeSection, setActiveSection] = useState("chats"); // chats | connections | discover | requests
  const [actionError, setActionError] = useState("");
  const [busyIds, setBusyIds] = useState(() => new Set());
  const busyRef = useRef(new Set());

  // Paginated Connections / Online Users state (Chats & Peers tabs)
  const [connPage, setConnPage] = useState(1);
  const [connOnlineOnly, setConnOnlineOnly] = useState(false);
  const [connList, setConnList] = useState([]);
  const [connPagination, setConnPagination] = useState(null);
  const [connCounts, setConnCounts] = useState({ connections: 0, online: 0 });
  const [connLoading, setConnLoading] = useState(false);
  const [connError, setConnError] = useState("");
  const connAbortRef = useRef(null);
  const connCacheRef = useRef(new Map());

  // Infinite Scroll Discover Users state
  const [discoverQuery, setDiscoverQuery] = useState("");
  const [discoverResults, setDiscoverResults] = useState([]);
  const [discoverPagination, setDiscoverPagination] = useState(null);
  const [discoverLoading, setDiscoverLoading] = useState(false);
  const [discoverLoadingMore, setDiscoverLoadingMore] = useState(false);
  const [discoverError, setDiscoverError] = useState("");
  const discoverAbortRef = useRef(null);
  const discoverSentinelRef = useRef(null);

  // Paginated Incoming & Sent Requests state
  const [incomingPage, setIncomingPage] = useState(1);
  const [incomingList, setIncomingList] = useState([]);
  const [incomingPagination, setIncomingPagination] = useState(null);
  const [incomingLoading, setIncomingLoading] = useState(false);
  const [incomingError, setIncomingError] = useState("");
  const incomingAbortRef = useRef(null);

  const [outgoingPage, setOutgoingPage] = useState(1);
  const [outgoingList, setOutgoingList] = useState([]);
  const [outgoingPagination, setOutgoingPagination] = useState(null);
  const [outgoingLoading, setOutgoingLoading] = useState(false);
  const [outgoingError, setOutgoingError] = useState("");
  const outgoingAbortRef = useRef(null);

  const [showCreateGroup, setShowCreateGroup] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [showGlobalSearch, setShowGlobalSearch] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [inspectProfileUserId, setInspectProfileUserId] = useState(null);

  const setKeyBusy = (key, busy) => {
    if (busy) busyRef.current.add(key);
    else busyRef.current.delete(key);
    setBusyIds(new Set(busyRef.current));
  };

  // Invalidate page cache when live connection state changes
  useEffect(() => {
    connCacheRef.current.clear();
  }, [connections, onlineUsers, unreadCounts]);

  // Reset connections page to 1 when search or onlineOnly filter changes
  useEffect(() => {
    setConnPage(1);
  }, [search, connOnlineOnly]);

  // Fetch server-paginated connections (with cache + request cancellation + debouncing)
  const fetchPaginatedConnections = useCallback(
    async ({ page = 1, q = "", onlineOnly = false, bypassCache = false } = {}) => {
      const cacheKey = `${page}|${q}|${onlineOnly ? 1 : 0}`;
      if (!bypassCache && connCacheRef.current.has(cacheKey)) {
        const cached = connCacheRef.current.get(cacheKey);
        setConnList(cached.items);
        setConnPagination(cached.pagination);
        setConnCounts(cached.counts);
        setConnError("");
        return;
      }

      connAbortRef.current?.abort();
      const ctrl = new AbortController();
      connAbortRef.current = ctrl;
      setConnLoading(true);
      setConnError("");

      try {
        const res = await apiClient.get("/api/v1/connections", {
          params: {
            section: "connections",
            page,
            limit: CONTACTS_PAGE_SIZE,
            ...(q.trim() ? { search: q.trim() } : {}),
            ...(onlineOnly ? { onlineOnly: "true" } : {}),
          },
          signal: ctrl.signal,
        });
        const data = res?.data?.data || {};
        const items = data.connections || data.items || [];
        const pagination = data.pagination || null;
        const counts = data.counts || {
          connections: pagination?.totalItems || items.length,
          online: items.filter((c) => c.user?.isOnline).length,
        };
        connCacheRef.current.set(cacheKey, { items, pagination, counts });
        setConnList(items);
        setConnPagination(pagination);
        setConnCounts(counts);
      } catch (err) {
        if (err?.code !== "ERR_CANCELED" && err?.name !== "CanceledError") {
          setConnError(err?.response?.data?.message || "Failed to load connections.");
        }
      } finally {
        setConnLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    if (activeSection !== "chats" && activeSection !== "connections") return;
    if (!user?._id) return;
    const timer = setTimeout(() => {
      fetchPaginatedConnections({
        page: connPage,
        q: search,
        onlineOnly: connOnlineOnly,
      });
    }, search.trim() ? 220 : 0);

    return () => {
      clearTimeout(timer);
      connAbortRef.current?.abort();
    };
  }, [
    activeSection,
    connPage,
    connOnlineOnly,
    search,
    connections.length,
    user?._id,
    fetchPaginatedConnections,
  ]);

  // Fetch Discover Users (page 1 or load-more infinite scroll)
  const fetchDiscoverPage = useCallback(
    async ({ page = 1, cursor = null, q = "", append = false, silent = false } = {}) => {
      if (!append) {
        discoverAbortRef.current?.abort();
      }
      const ctrl = new AbortController();
      discoverAbortRef.current = ctrl;

      if (!silent) {
        if (append) setDiscoverLoadingMore(true);
        else setDiscoverLoading(true);
      }
      setDiscoverError("");

      try {
        const res = await apiClient.get("/api/v1/connections/discover", {
          params: {
            page,
            limit: DISCOVER_PAGE_SIZE,
            ...(q.trim() ? { search: q.trim() } : {}),
            ...(append && cursor ? { cursor } : {}),
          },
          signal: ctrl.signal,
        });
        const data = res?.data?.data || {};
        const incoming = data.users || [];
        const pagination = data.pagination || null;

        setDiscoverResults((prev) => {
          if (!append) return incoming;
          const seen = new Set(prev.map((u) => u._id?.toString()));
          const deduped = incoming.filter((u) => !seen.has(u._id?.toString()));
          return [...prev, ...deduped];
        });
        setDiscoverPagination(pagination);
      } catch (err) {
        if (err?.code !== "ERR_CANCELED" && err?.name !== "CanceledError") {
          setDiscoverError(err?.response?.data?.message || "Failed to load people.");
        }
      } finally {
        if (!silent) {
          setDiscoverLoading(false);
          setDiscoverLoadingMore(false);
        }
      }
    },
    []
  );

  // Trigger Discover reset & search on query change or tab activation
  useEffect(() => {
    if (activeSection !== "discover") return;
    const timer = setTimeout(() => {
      fetchDiscoverPage({ page: 1, q: discoverQuery, append: false, silent: false });
    }, 220);
    return () => {
      clearTimeout(timer);
      discoverAbortRef.current?.abort();
    };
  }, [activeSection, discoverQuery, fetchDiscoverPage]);

  // Sync connection statuses in Discover silently without losing scroll position
  useEffect(() => {
    if (activeSection !== "discover" || discoverResults.length === 0) return;
    const statusByUserId = new Map();
    connections.forEach((c) => {
      if (c.user?._id) {
        statusByUserId.set(c.user._id.toString(), {
          connectionStatus: "connected",
          connectionId: c.connectionId,
        });
      }
    });
    incomingRequests.forEach((r) => {
      if (r.user?._id) {
        statusByUserId.set(r.user._id.toString(), {
          connectionStatus: "pending_received",
          connectionId: r.connectionId,
        });
      }
    });
    outgoingRequests.forEach((r) => {
      if (r.user?._id) {
        statusByUserId.set(r.user._id.toString(), {
          connectionStatus: "pending_sent",
          connectionId: r.connectionId,
        });
      }
    });
    setDiscoverResults((prev) =>
      prev.map((p) => {
        const nextRel = statusByUserId.get(p._id?.toString()) || {
          connectionStatus: "none",
          connectionId: null,
        };
        if (
          p.connectionStatus === nextRel.connectionStatus &&
          p.connectionId === nextRel.connectionId
        ) {
          return p;
        }
        return { ...p, ...nextRel };
      })
    );
  }, [activeSection, connections, incomingRequests, outgoingRequests, discoverResults.length]);

  // Infinite scroll IntersectionObserver for Discover
  useEffect(() => {
    if (activeSection !== "discover") return;
    const el = discoverSentinelRef.current;
    if (!el || !discoverPagination?.hasNextPage || discoverLoading || discoverLoadingMore) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && discoverPagination?.hasNextPage && !discoverLoadingMore) {
          fetchDiscoverPage({
            page: (discoverPagination.currentPage || 1) + 1,
            cursor: discoverPagination.nextCursor || null,
            q: discoverQuery,
            append: true,
          });
        }
      },
      { threshold: 0.2 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [
    activeSection,
    discoverPagination,
    discoverLoading,
    discoverLoadingMore,
    discoverQuery,
    fetchDiscoverPage,
  ]);

  // Fetch paginated Incoming & Outgoing requests when Requests tab is open
  const fetchIncomingRequestsPage = useCallback(async (pageNum = 1) => {
    incomingAbortRef.current?.abort();
    const ctrl = new AbortController();
    incomingAbortRef.current = ctrl;
    setIncomingLoading(true);
    setIncomingError("");
    try {
      const res = await apiClient.get("/api/v1/connections", {
        params: { section: "incoming", page: pageNum, limit: REQUESTS_PAGE_SIZE },
        signal: ctrl.signal,
      });
      const data = res?.data?.data || {};
      setIncomingList(data.incomingRequests || data.items || []);
      setIncomingPagination(data.pagination || null);
    } catch (err) {
      if (err?.code !== "ERR_CANCELED" && err?.name !== "CanceledError") {
        setIncomingError(err?.response?.data?.message || "Failed to load incoming requests.");
      }
    } finally {
      setIncomingLoading(false);
    }
  }, []);

  const fetchOutgoingRequestsPage = useCallback(async (pageNum = 1) => {
    outgoingAbortRef.current?.abort();
    const ctrl = new AbortController();
    outgoingAbortRef.current = ctrl;
    setOutgoingLoading(true);
    setOutgoingError("");
    try {
      const res = await apiClient.get("/api/v1/connections", {
        params: { section: "outgoing", page: pageNum, limit: REQUESTS_PAGE_SIZE },
        signal: ctrl.signal,
      });
      const data = res?.data?.data || {};
      setOutgoingList(data.outgoingRequests || data.items || []);
      setOutgoingPagination(data.pagination || null);
    } catch (err) {
      if (err?.code !== "ERR_CANCELED" && err?.name !== "CanceledError") {
        setOutgoingError(err?.response?.data?.message || "Failed to load sent requests.");
      }
    } finally {
      setOutgoingLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeSection !== "requests") return;
    fetchIncomingRequestsPage(incomingPage);
    return () => incomingAbortRef.current?.abort();
  }, [activeSection, incomingPage, incomingRequests.length, fetchIncomingRequestsPage]);

  useEffect(() => {
    if (activeSection !== "requests") return;
    fetchOutgoingRequestsPage(outgoingPage);
    return () => outgoingAbortRef.current?.abort();
  }, [activeSection, outgoingPage, outgoingRequests.length, fetchOutgoingRequestsPage]);

  // Overlay live Socket.IO online status & unread counts on current page items
  const connectedContacts = useMemo(() => {
    const onlineSet = new Set(
      (onlineUsers || []).map((u) => u?.mongodbId?.toString()).filter(Boolean)
    );
    const sockUnreadMap = new Map();
    (onlineUsers || [])
      .filter((u) => u && u.mongodbId)
      .forEach((u) => {
        sockUnreadMap.set(u.mongodbId.toString(), u.unreadMessages || 0);
      });

    const sourceList = connList.length > 0 || connPagination ? connList : connections;

    let list = (sourceList || [])
      .filter((c) => c?.user?._id)
      .map((c) => {
        const u = c.user;
        const uid = u._id.toString();
        const isLiveOnline = onlineSet.size > 0 ? onlineSet.has(uid) : Boolean(u.isOnline);
        const unread = unreadCounts?.[uid] ?? sockUnreadMap.get(uid) ?? u.unreadCount ?? 0;
        return {
          _id: u._id,
          username: u.username,
          name: u.name || "",
          email: u.email,
          image: u.pic || "",
          pic: u.pic || "",
          bio: u.bio || "",
          lastSeen: u.lastSeen,
          isOnline: isLiveOnline || Boolean(u.isOnline),
          connectionId: c.connectionId,
          unreadMessages: unread,
        };
      });

    if (connOnlineOnly) {
      list = list.filter((c) => c.isOnline);
    }

    return list.sort((a, b) => {
      if ((b.unreadMessages || 0) !== (a.unreadMessages || 0)) {
        return (b.unreadMessages || 0) - (a.unreadMessages || 0);
      }
      if (a.isOnline !== b.isOnline) {
        return a.isOnline ? -1 : 1;
      }
      return (a.name || a.username || "").localeCompare(b.name || b.username || "");
    });
  }, [connList, connPagination, connections, onlineUsers, unreadCounts, connOnlineOnly]);

  const filteredGroups = useMemo(() => {
    if (!search.trim()) return groups || [];
    const q = search.toLowerCase();
    return (groups || []).filter(
      (g) =>
        g.name?.toLowerCase().includes(q) ||
        g.description?.toLowerCase().includes(q)
    );
  }, [groups, search]);

  // Connection actions with busy guard, API-truth updates & cache invalidation
  const handleSendConnect = async (person) => {
    const targetUserId = person?._id?.toString();
    if (!targetUserId || busyRef.current.has(targetUserId)) return;
    setActionError("");
    setKeyBusy(targetUserId, true);
    try {
      const res = await apiClient.post(`/api/v1/connections/request/${targetUserId}`);
      const nextStatus = res?.data?.data?.connectionStatus || "pending_sent";
      const nextConn = res?.data?.data?.connection;

      setDiscoverResults((prev) =>
        prev.map((u) =>
          u._id?.toString() === targetUserId
            ? {
                ...u,
                connectionStatus: nextStatus,
                connectionId: nextConn?._id || u.connectionId,
              }
            : u
        )
      );
      await refreshConnections();
      connCacheRef.current.clear();
      if (nextStatus === "connected") {
        refreshStories();
        showToast(`You are now connected with ${person.username}`);
      } else {
        showToast(`Connection request sent to ${person.username}`);
      }
    } catch (err) {
      const msg = err?.response?.data?.message || "Could not send connection request.";
      setActionError(msg);
      showToast(msg, "error");
    } finally {
      setKeyBusy(targetUserId, false);
    }
  };

  const handleAcceptRequest = async (connectionId, username = "") => {
    if (!connectionId || busyRef.current.has(connectionId)) return;
    setActionError("");
    setKeyBusy(connectionId, true);
    try {
      await apiClient.post(`/api/v1/connections/${connectionId}/accept`);
      setDiscoverResults((prev) =>
        prev.map((u) =>
          u.connectionId === connectionId ? { ...u, connectionStatus: "connected" } : u
        )
      );
      connCacheRef.current.clear();
      await Promise.all([refreshConnections(), refreshStories()]);
      if (activeSection === "requests") {
        fetchIncomingRequestsPage(incomingPage);
      }
      showToast(`Connected${username ? ` with ${username}` : ""}`);
    } catch (err) {
      const msg = err?.response?.data?.message || "Could not accept connection request.";
      setActionError(msg);
      showToast(msg, "error");
    } finally {
      setKeyBusy(connectionId, false);
    }
  };

  const handleRejectRequest = async (connectionId) => {
    if (!connectionId || busyRef.current.has(connectionId)) return;
    setActionError("");
    setKeyBusy(connectionId, true);
    try {
      await apiClient.post(`/api/v1/connections/${connectionId}/reject`);
      setDiscoverResults((prev) =>
        prev.map((u) =>
          u.connectionId === connectionId
            ? { ...u, connectionStatus: "none", connectionId: null }
            : u
        )
      );
      await refreshConnections();
      if (activeSection === "requests") {
        fetchIncomingRequestsPage(incomingPage);
      }
      showToast("Connection request declined");
    } catch (err) {
      const msg = err?.response?.data?.message || "Could not reject connection request.";
      setActionError(msg);
      showToast(msg, "error");
    } finally {
      setKeyBusy(connectionId, false);
    }
  };

  const handleCancelRequest = async (connectionId) => {
    if (!connectionId || busyRef.current.has(connectionId)) return;
    setActionError("");
    setKeyBusy(connectionId, true);
    try {
      await apiClient.delete(`/api/v1/connections/${connectionId}/cancel`);
      setDiscoverResults((prev) =>
        prev.map((u) =>
          u.connectionId === connectionId
            ? { ...u, connectionStatus: "none", connectionId: null }
            : u
        )
      );
      await refreshConnections();
      if (activeSection === "requests") {
        fetchOutgoingRequestsPage(outgoingPage);
      }
      showToast("Connection request cancelled");
    } catch (err) {
      const msg = err?.response?.data?.message || "Could not cancel request.";
      setActionError(msg);
      showToast(msg, "error");
    } finally {
      setKeyBusy(connectionId, false);
    }
  };

  const handleRemoveConnection = async (contact) => {
    const cid = contact?.connectionId;
    if (!cid || busyRef.current.has(cid)) return;
    setActionError("");
    setKeyBusy(cid, true);
    try {
      await apiClient.delete(`/api/v1/connections/${cid}`);
      connCacheRef.current.clear();
      await Promise.all([refreshConnections(), refreshStories()]);
      await fetchPaginatedConnections({
        page: connPage,
        q: search,
        onlineOnly: connOnlineOnly,
        bypassCache: true,
      });
      showToast(`Removed ${contact.username} from connections`);
    } catch (err) {
      const msg = err?.response?.data?.message || "Could not remove connection.";
      setActionError(msg);
      showToast(msg, "error");
    } finally {
      setKeyBusy(cid, false);
    }
  };

  const handleQuickVideoCall = (contact) => {
    if (!user || !contact) return;
    setUser2(contact);
    socket.emit("new-video-call", { user, user2: contact });
    setCalling(true);
  };

  const pendingCount = incomingPagination?.totalItems ?? incomingRequests?.length ?? 0;
  const unreadNotifCount = (notifications || []).filter((n) => !n.read).length;
  const totalBellCount = pendingCount + unreadNotifCount;
  const liveOnlineCount = Math.max(
    connCounts?.online || 0,
    (onlineUsers || []).length
  );
  const totalConnectedCount = connPagination?.totalItems ?? connCounts?.connections ?? connections.length;

  return (
    <aside className="flex flex-col h-full w-full overflow-hidden relative bg-[var(--bg-sidebar)]">
      {/* Top Brand + Action Toolbar */}
      <div className="border-b border-[var(--border-subtle)] flex items-center justify-between px-4 py-3 shrink-0 bg-[var(--bg-header)]">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-[var(--color-primary)] text-[var(--text-on-primary)] flex-center shrink-0">
            <Video className="w-4 h-4" strokeWidth={2} />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-semibold tracking-tight text-[var(--text-primary)] leading-tight">
              VidChat
            </h2>
            <div className="flex items-center gap-1.5 text-[11px] font-medium">
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  isConnected
                    ? "bg-[var(--color-success)]"
                    : "bg-[var(--color-warning)] animate-pulse"
                }`}
              />
              <span
                className={
                  isConnected ? "text-[var(--color-success)]" : "text-[var(--color-warning)]"
                }
              >
                {isConnected ? "Connected" : "Reconnecting..."}
              </span>
            </div>
          </div>
        </div>

        {/* Utility Icons */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => {
              setShowNotifications((prev) => !prev);
              if (!showNotifications) markAllNotificationsRead();
            }}
            title="Notifications"
            aria-label="Notifications"
            className="relative w-8 h-8 flex-center rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
          >
            <Bell className="w-4 h-4" strokeWidth={1.8} />
            {totalBellCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-[var(--color-primary)] text-[var(--text-on-primary)] text-[10px] leading-none font-semibold flex-center tabular-nums ring-2 ring-[var(--bg-header)]">
                {totalBellCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setShowGlobalSearch(true)}
            title="Search all messages"
            aria-label="Search all messages"
            className="w-8 h-8 flex-center rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
          >
            <Search className="w-4 h-4" strokeWidth={1.8} />
          </button>

          <button
            type="button"
            onClick={() => setShowCreateGroup(true)}
            title="Create group chat"
            aria-label="Create group chat"
            className="w-8 h-8 flex-center rounded-lg text-[var(--text-secondary)] hover:text-[var(--color-primary)] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
          >
            <Users className="w-4 h-4" strokeWidth={1.8} />
          </button>

          <button
            type="button"
            onClick={toggleTheme}
            title={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
            aria-label="Toggle theme"
            className="w-8 h-8 flex-center rounded-lg text-[var(--text-secondary)] hover:text-[var(--color-primary)] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
          >
            {theme === "dark" ? (
              <Sun className="w-4 h-4" strokeWidth={1.8} />
            ) : (
              <Moon className="w-4 h-4" strokeWidth={1.8} />
            )}
          </button>

          <button
            type="button"
            onClick={() => setShowProfileModal(true)}
            title="Profile & Settings"
            aria-label="Profile and settings"
            className="ml-0.5 w-8 h-8 flex-center rounded-full cursor-pointer"
          >
            <div className="w-8 h-8 rounded-full overflow-hidden border border-[var(--border-strong)] bg-[var(--bg-secondary)] flex-center">
              <SafeAvatar
                src={user?.pic}
                alt={user?.username}
                className="w-full h-full object-cover"
                fallback={
                  <Settings className="w-4 h-4 text-[var(--text-secondary)]" strokeWidth={1.8} />
                }
              />
            </div>
          </button>
        </div>
      </div>

      {/* Live Notifications Dropdown Panel */}
      {showNotifications && (
        <div className="absolute top-14 left-3 right-3 z-40 surface-panel rounded-xl p-3.5 space-y-2.5 max-h-72 flex flex-col animate-fade-in-scale">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              Notifications
            </span>
            <div className="flex items-center gap-2">
              {notifications.length > 0 && (
                <button
                  type="button"
                  onClick={clearNotifications}
                  className="text-[11px] font-medium text-[var(--color-primary)] hover:underline cursor-pointer"
                >
                  Clear
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowNotifications(false)}
                aria-label="Close notifications"
                className="p-1 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {pendingCount > 0 && (
            <button
              type="button"
              onClick={() => {
                setActiveSection("requests");
                setShowNotifications(false);
              }}
              className="w-full text-left px-3 py-2 rounded-lg bg-[var(--color-accent-soft)] border border-[var(--color-accent)]/40 text-xs font-medium text-[var(--text-primary)] flex items-center justify-between cursor-pointer"
            >
              <span>
                {pendingCount} pending connection request{pendingCount > 1 ? "s" : ""}
              </span>
              <span className="text-[11px] text-[var(--color-primary)] font-semibold">Review</span>
            </button>
          )}

          <div className="overflow-y-auto scrollbar space-y-1.5">
            {notifications.length > 0 ? (
              notifications.map((n) => (
                <div
                  key={n.id}
                  onClick={() => {
                    if (n.type === "connection_request") setActiveSection("requests");
                    if (n.type === "connection_accepted" && n.user?._id) {
                      setInspectProfileUserId(n.user._id);
                    }
                    setShowNotifications(false);
                  }}
                  className="px-3 py-2 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] cursor-pointer flex items-start justify-between gap-2"
                >
                  <p className="text-xs text-[var(--text-primary)] leading-snug">{n.text}</p>
                  <span className="text-[10px] text-[var(--text-muted)] shrink-0">
                    {formatTimeAgoOrClock(n.createdAt)}
                  </span>
                </div>
              ))
            ) : pendingCount === 0 ? (
              <p className="text-xs text-[var(--text-secondary)] text-center py-4">
                You're all caught up.
              </p>
            ) : null}
          </div>
        </div>
      )}

      {/* Authorized Stories / 24h Status */}
      <StoriesBar />

      {/* Section Navigation Tabs */}
      <div className="px-3 pt-2.5 pb-2 border-b border-[var(--border-subtle)] shrink-0 space-y-2.5">
        <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-[var(--bg-app)] border border-[var(--border-subtle)]">
          {[
            { id: "chats", label: "Chats", iconEl: <MessageCircle className="w-3.5 h-3.5 shrink-0" strokeWidth={1.8} /> },
            { id: "connections", label: "Peers", iconEl: <UsersRound className="w-3.5 h-3.5 shrink-0" strokeWidth={1.8} /> },
            { id: "discover", label: "Discover", iconEl: <Search className="w-3.5 h-3.5 shrink-0" strokeWidth={1.8} /> },
            { id: "requests", label: "Requests", iconEl: <Clock className="w-3.5 h-3.5 shrink-0" strokeWidth={1.8} />, badge: pendingCount },
          ].map(({ id, label, iconEl, badge }) => {
            const active = activeSection === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setActionError("");
                  setActiveSection(id);
                }}
                title={label}
                aria-label={label}
                className={`py-1.5 px-1 rounded-lg text-[10.5px] sm:text-[11px] font-medium inline-flex items-center justify-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? "bg-[var(--color-primary)] text-[var(--text-on-primary)]"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                }`}
              >
                {iconEl}
                <span>{label}</span>
                {badge > 0 && (
                  <span
                    className={`inline-flex items-center justify-center min-w-[16px] h-4 px-1 rounded-full text-[10px] leading-none font-semibold tabular-nums ${
                      active
                        ? "bg-[var(--bg-surface)] text-[var(--color-primary)]"
                        : "bg-[var(--color-primary)] text-[var(--text-on-primary)]"
                    }`}
                  >
                    {badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Search bar for active section */}
        {activeSection !== "requests" && (
          <div className="relative flex items-center">
            <Search
              className="w-4 h-4 absolute left-3 text-[var(--text-muted)] pointer-events-none"
              strokeWidth={1.8}
            />
            <input
              value={activeSection === "discover" ? discoverQuery : search}
              onChange={(e) =>
                activeSection === "discover"
                  ? setDiscoverQuery(e.target.value)
                  : setSearch(e.target.value)
              }
              type="text"
              aria-label={
                activeSection === "discover"
                  ? "Search users to connect"
                  : "Search connections and groups"
              }
              placeholder={
                activeSection === "discover"
                  ? "Search people by name or username..."
                  : activeSection === "connections"
                  ? "Filter your connections..."
                  : "Search connections or groups..."
              }
              className="w-full input-field rounded-xl pl-9 pr-9 py-2 text-sm"
            />
            {(activeSection === "discover" ? discoverQuery : search) && (
              <button
                type="button"
                onClick={() =>
                  activeSection === "discover" ? setDiscoverQuery("") : setSearch("")
                }
                title="Clear search"
                aria-label="Clear search"
                className="absolute right-2.5 p-1 rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}

        {/* Filter toggle for All vs Online Users in Chats & Peers */}
        {(activeSection === "chats" || activeSection === "connections") && (
          <div className="flex items-center gap-1.5 px-0.5">
            <button
              type="button"
              onClick={() => setConnOnlineOnly(false)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer transition-colors ${
                !connOnlineOnly
                  ? "bg-[var(--color-accent-soft)] text-[var(--color-primary)] border border-[var(--color-primary)]/35"
                  : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
              }`}
            >
              All ({totalConnectedCount})
            </button>
            <button
              type="button"
              onClick={() => setConnOnlineOnly(true)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer transition-colors ${
                connOnlineOnly
                  ? "bg-[var(--color-success-soft)] text-[var(--color-success)] border border-[var(--color-success)]/35"
                  : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
              }`}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-[var(--color-success)]" />
              <span>Online ({liveOnlineCount})</span>
            </button>
          </div>
        )}

        {actionError && (
          <div
            role="alert"
            className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[var(--color-danger-soft)] border border-[var(--color-danger)]/30 text-[var(--color-danger)] text-xs"
          >
            <div className="flex items-center gap-1.5 min-w-0">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{actionError}</span>
            </div>
            <button
              type="button"
              onClick={() => setActionError("")}
              aria-label="Dismiss error"
              className="cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Main Sidebar Body */}
      <div className="flex-1 min-h-0 px-2.5 py-2.5 overflow-y-auto overflow-x-hidden scrollbar space-y-4">
        {activeSection === "chats" && (
          <>
            {/* Group Chats */}
            <div className="space-y-1">
              <div className="flex items-center justify-between px-2 py-1">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                  Group Chats ({filteredGroups.length})
                </span>
                <button
                  type="button"
                  onClick={() => setShowCreateGroup(true)}
                  title="Create new group"
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--color-primary)] hover:underline cursor-pointer"
                >
                  <Plus className="w-3 h-3" /> New
                </button>
              </div>

              {filteredGroups.map((group) => {
                const isActive = selectedGroup?._id === group._id;
                return (
                  <button
                    key={group._id}
                    type="button"
                    onClick={() => setSelectedGroup(group)}
                    className={`w-full text-left relative py-2.5 px-3 rounded-xl gap-3 cursor-pointer transition-colors duration-150 flex items-center ${
                      isActive
                        ? "bg-[var(--bg-active)] border border-[var(--border-strong)]"
                        : "border border-transparent hover:bg-[var(--bg-hover)]"
                    }`}
                  >
                    {isActive && (
                      <span className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-6 rounded-r-full bg-[var(--color-primary)]" />
                    )}
                    <div className="w-10 h-10 rounded-xl overflow-hidden bg-[var(--bg-surface)] border border-[var(--border-subtle)] flex-center shrink-0 text-[var(--color-primary)]">
                      <SafeAvatar
                        src={group.avatar}
                        alt={group.name}
                        className="w-full h-full object-cover"
                        fallback={<Users className="w-4 h-4" strokeWidth={1.8} />}
                      />
                    </div>
                    <div className="flex-1 min-w-0">
                      <h4 className="text-sm font-medium truncate text-[var(--text-primary)]">
                        {group.name}
                      </h4>
                      <p className="text-xs text-[var(--text-secondary)] truncate mt-0.5">
                        {group.lastMessage?.deletedForEveryone || group.lastMessage?.isDeleted
                          ? "This message was deleted"
                          : group.lastMessage?.message
                          ? `${group.lastMessage.user?.username || "Member"}: ${group.lastMessage.message}`
                          : group.lastMessage?.attachment?.fileName
                          ? `${group.lastMessage.user?.username || "Member"}: ${group.lastMessage.attachment.fileName}`
                          : `${group.members?.length || 0} members`}
                      </p>
                    </div>
                    {group.unreadCount > 0 && (
                      <span className="shrink-0 inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-[var(--color-primary)] text-[var(--text-on-primary)] font-semibold text-[11px] leading-none tabular-nums">
                        {group.unreadCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Direct Messages (Paginated) */}
            <div className="space-y-1">
              <div className="flex items-center justify-between px-2 py-1">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                  Direct Messages ({totalConnectedCount})
                </span>
                <span className="text-[11px] font-medium tabular-nums text-[var(--color-success)]">
                  {liveOnlineCount} online
                </span>
              </div>

              {connError && (
                <div className="px-3 py-2 rounded-lg bg-[var(--color-danger-soft)] text-[var(--color-danger)] text-xs">
                  {connError}
                </div>
              )}

              {connLoading && connectedContacts.length === 0 ? (
                <div className="space-y-2 px-1">
                  <div className="h-14 rounded-xl skeleton-shimmer" />
                  <div className="h-14 rounded-xl skeleton-shimmer" />
                </div>
              ) : connectedContacts.length > 0 ? (
                <>
                  {connectedContacts.map((contact) => (
                    <UserCard
                      key={contact._id}
                      user={contact}
                      isOnline={contact.isOnline}
                      lastSeen={contact.lastSeen}
                      onVideoCall={handleQuickVideoCall}
                      onOpenProfile={(uid) => setInspectProfileUserId(uid)}
                    />
                  ))}
                  <PaginationControls
                    pagination={connPagination}
                    loading={connLoading}
                    onPageChange={setConnPage}
                  />
                </>
              ) : (
                <div className="w-full py-10 flex-center flex-col gap-3 px-6 text-center">
                  <div className="w-10 h-10 rounded-xl bg-[var(--color-accent-soft)] text-[var(--color-primary)] flex-center">
                    <UsersRound className="w-5 h-5" strokeWidth={1.8} />
                  </div>
                  <div className="space-y-1">
                    <p className="text-xs font-semibold text-[var(--text-primary)]">
                      {connOnlineOnly
                        ? "No connections online"
                        : search
                        ? "No matching connections"
                        : "No connections yet"}
                    </p>
                    <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed">
                      {connOnlineOnly
                        ? "Switch back to All to message offline connections."
                        : "Discover people and connect mutually to start messaging, viewing stories, and video calling."}
                    </p>
                  </div>
                  {!connOnlineOnly && (
                    <button
                      type="button"
                      onClick={() => setActiveSection("discover")}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl btn-primary text-xs font-medium cursor-pointer"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      <span>Discover Users</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </>
        )}

        {activeSection === "connections" && (
          <div className="space-y-2">
            <div className="flex items-center justify-between px-2 py-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                {connOnlineOnly
                  ? `Online Peers (${liveOnlineCount})`
                  : `My Connections (${totalConnectedCount})`}
              </span>
              <span className="text-[11px] font-medium tabular-nums text-[var(--color-success)]">
                {liveOnlineCount} online
              </span>
            </div>

            {connError && (
              <div className="px-3 py-2 rounded-lg bg-[var(--color-danger-soft)] text-[var(--color-danger)] text-xs">
                {connError}
              </div>
            )}

            {connLoading && connectedContacts.length === 0 ? (
              <div className="space-y-2 px-1">
                <div className="h-14 rounded-xl skeleton-shimmer" />
                <div className="h-14 rounded-xl skeleton-shimmer" />
              </div>
            ) : connectedContacts.length > 0 ? (
              <>
                {connectedContacts.map((contact) => (
                  <UserCard
                    key={contact._id}
                    user={contact}
                    isOnline={contact.isOnline}
                    lastSeen={contact.lastSeen}
                    showExplicitActions
                    onVideoCall={handleQuickVideoCall}
                    onOpenProfile={(uid) => setInspectProfileUserId(uid)}
                    onRemoveConnection={handleRemoveConnection}
                  />
                ))}
                <PaginationControls
                  pagination={connPagination}
                  loading={connLoading}
                  onPageChange={setConnPage}
                />
              </>
            ) : (
              <div className="w-full py-12 flex-center flex-col gap-3 px-6 text-center">
                <div className="w-10 h-10 rounded-xl bg-[var(--color-accent-soft)] text-[var(--color-primary)] flex-center">
                  <UsersRound className="w-5 h-5" strokeWidth={1.8} />
                </div>
                <p className="text-xs font-semibold text-[var(--text-primary)]">
                  {connOnlineOnly
                    ? "No connections currently online"
                    : search
                    ? "No matching connections"
                    : "No accepted connections yet"}
                </p>
                {!connOnlineOnly && (
                  <button
                    type="button"
                    onClick={() => setActiveSection("discover")}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl btn-primary text-xs font-medium cursor-pointer"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>Find People</span>
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {activeSection === "discover" && (
          <div className="space-y-2">
            <div className="flex items-center justify-between px-2 py-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                Discover People
              </span>
              {discoverPagination?.totalItems > 0 && (
                <span className="text-[10px] text-[var(--text-muted)] tabular-nums">
                  {discoverResults.length} / {discoverPagination.totalItems}
                </span>
              )}
            </div>

            {discoverError && (
              <div
                role="alert"
                className="flex items-center gap-2 px-3 py-2 rounded-lg bg-[var(--color-danger-soft)] border border-[var(--color-danger)]/30 text-[var(--color-danger)] text-xs"
              >
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{discoverError}</span>
              </div>
            )}

            {discoverLoading ? (
              <div className="space-y-2 px-1">
                <div className="h-14 rounded-xl skeleton-shimmer" />
                <div className="h-14 rounded-xl skeleton-shimmer" />
                <div className="h-14 rounded-xl skeleton-shimmer" />
              </div>
            ) : discoverResults.length > 0 ? (
              <>
                {discoverResults.map((person) => {
                  const status = person.connectionStatus;
                  const isBusy =
                    busyIds.has(person._id?.toString()) ||
                    (person.connectionId && busyIds.has(person.connectionId?.toString()));

                  return (
                    <div
                      key={person._id}
                      className="flex items-center justify-between gap-2.5 p-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] transition-colors"
                    >
                      <button
                        type="button"
                        onClick={() => setInspectProfileUserId(person._id)}
                        className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                      >
                        <div className="w-10 h-10 rounded-full overflow-hidden bg-[var(--bg-secondary)] border border-[var(--border-subtle)] flex-center shrink-0">
                          <SafeAvatar
                            src={person.pic}
                            alt={person.username}
                            className="w-full h-full object-cover"
                            fallback={<UserIcon className="w-4 h-4 text-[var(--text-secondary)]" />}
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium text-[var(--text-primary)] truncate">
                            {person.name || person.username}
                          </p>
                          <p className="text-[11px] text-[var(--text-secondary)] truncate">
                            @{person.username}
                            {person.bio ? ` · ${person.bio}` : ""}
                          </p>
                        </div>
                      </button>

                      {status === "none" && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleSendConnect(person);
                          }}
                          title={`Send connection request to ${person.username}`}
                          aria-label={`Connect with ${person.username}`}
                          className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg btn-primary text-xs font-medium cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                        >
                          {isBusy ? (
                            <span className="w-3.5 h-3.5 rounded-full border-2 border-current/30 border-t-current animate-spin" />
                          ) : (
                            <UserPlus className="w-3.5 h-3.5" />
                          )}
                          <span>{isBusy ? "Sending" : "Connect"}</span>
                        </button>
                      )}

                      {status === "pending_sent" && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleCancelRequest(person.connectionId);
                          }}
                          title="Request sent — click to cancel"
                          aria-label={`Cancel connection request to ${person.username}`}
                          className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg btn-secondary hover:border-[var(--color-danger)] hover:text-[var(--color-danger)] text-[var(--color-warning)] text-xs font-medium cursor-pointer disabled:opacity-60"
                        >
                          {isBusy ? (
                            <span className="w-3 h-3 rounded-full border-2 border-current/30 border-t-current animate-spin" />
                          ) : (
                            <Clock className="w-3.5 h-3.5" />
                          )}
                          <span>{isBusy ? "Cancelling" : "Request Sent"}</span>
                        </button>
                      )}

                      {status === "pending_received" && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleAcceptRequest(person.connectionId, person.username);
                          }}
                          title={`Accept request from ${person.username}`}
                          aria-label={`Accept request from ${person.username}`}
                          className="shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[var(--color-success)] hover:opacity-90 text-[#FFFAF6] text-xs font-medium cursor-pointer disabled:opacity-60"
                        >
                          {isBusy ? (
                            <span className="w-3.5 h-3.5 rounded-full border-2 border-current/30 border-t-current animate-spin" />
                          ) : (
                            <Check className="w-3.5 h-3.5" />
                          )}
                          <span>Accept Request</span>
                        </button>
                      )}

                      {status === "connected" && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setInspectProfileUserId(person._id);
                          }}
                          title="Connected — view profile & actions"
                          aria-label={`Connected with ${person.username}`}
                          className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--color-success-soft)] text-[var(--color-success)] text-xs font-medium cursor-pointer"
                        >
                          <UserCheck className="w-3.5 h-3.5" />
                          <span>Connected</span>
                        </button>
                      )}
                    </div>
                  );
                })}

                {/* Infinite Scroll Sentinel + Manual Load More Fallback */}
                <div ref={discoverSentinelRef} className="pt-1 flex justify-center">
                  {discoverPagination?.hasNextPage && (
                    <button
                      type="button"
                      disabled={discoverLoadingMore}
                      onClick={() =>
                        fetchDiscoverPage({
                          page: (discoverPagination.currentPage || 1) + 1,
                          cursor: discoverPagination.nextCursor || null,
                          q: discoverQuery,
                          append: true,
                        })
                      }
                      className="px-4 py-1.5 rounded-full btn-secondary text-xs font-medium cursor-pointer disabled:opacity-60"
                    >
                      {discoverLoadingMore ? "Loading more..." : "Load more people"}
                    </button>
                  )}
                </div>
              </>
            ) : (
              <div className="py-12 text-center space-y-2">
                <Search className="w-6 h-6 mx-auto text-[var(--text-muted)]" strokeWidth={1.6} />
                <p className="text-xs text-[var(--text-secondary)]">
                  No users found{discoverQuery ? ` matching "${discoverQuery}"` : ""}.
                </p>
              </div>
            )}
          </div>
        )}

        {activeSection === "requests" && (
          <div className="space-y-4">
            {/* Incoming Requests (Paginated) */}
            <div className="space-y-2">
              <div className="flex items-center justify-between px-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                  Incoming Requests ({incomingPagination?.totalItems ?? incomingList.length})
                </span>
              </div>

              {incomingError && (
                <div className="px-3 py-2 rounded-lg bg-[var(--color-danger-soft)] text-[var(--color-danger)] text-xs">
                  {incomingError}
                </div>
              )}

              {incomingLoading ? (
                <div className="space-y-2">
                  <div className="h-16 rounded-xl skeleton-shimmer" />
                </div>
              ) : incomingList.length > 0 ? (
                <>
                  {incomingList.map((req) => {
                    const isBusy = busyIds.has(req.connectionId);
                    return (
                      <div
                        key={req.connectionId}
                        className="p-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] space-y-2.5"
                      >
                        <button
                          type="button"
                          onClick={() => setInspectProfileUserId(req.user?._id)}
                          className="flex items-center gap-3 w-full text-left cursor-pointer"
                        >
                          <div className="w-10 h-10 rounded-full overflow-hidden bg-[var(--bg-secondary)] border border-[var(--border-subtle)] flex-center shrink-0">
                            <SafeAvatar
                              src={req.user?.pic}
                              alt={req.user?.username}
                              className="w-full h-full object-cover"
                              fallback={<UserIcon className="w-4 h-4 text-[var(--text-secondary)]" />}
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-medium text-[var(--text-primary)] truncate">
                              {req.user?.name || req.user?.username}
                            </p>
                            <p className="text-[11px] text-[var(--text-secondary)] truncate">
                              @{req.user?.username}
                              {req.user?.bio ? ` · ${req.user.bio}` : " · Wants to connect"}
                            </p>
                          </div>
                        </button>

                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleAcceptRequest(req.connectionId, req.user?.username)}
                            className="py-1.5 px-3 rounded-lg bg-[var(--color-success)] hover:opacity-90 text-[#FFFAF6] text-xs font-medium flex-center gap-1.5 cursor-pointer disabled:opacity-60"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Accept</span>
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleRejectRequest(req.connectionId)}
                            className="py-1.5 px-3 rounded-lg btn-secondary hover:border-[var(--color-danger)] hover:text-[var(--color-danger)] text-xs font-medium flex-center gap-1.5 cursor-pointer disabled:opacity-60"
                          >
                            <X className="w-3.5 h-3.5" />
                            <span>Reject</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                  <PaginationControls
                    compact
                    pagination={incomingPagination}
                    loading={incomingLoading}
                    onPageChange={setIncomingPage}
                  />
                </>
              ) : (
                <p className="text-xs text-[var(--text-secondary)] px-2 py-4 text-center">
                  No incoming connection requests.
                </p>
              )}
            </div>

            {/* Sent Requests (Paginated) */}
            <div className="space-y-2 pt-2 border-t border-[var(--border-subtle)]">
              <div className="flex items-center justify-between px-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                  Sent Requests ({outgoingPagination?.totalItems ?? outgoingList.length})
                </span>
              </div>

              {outgoingError && (
                <div className="px-3 py-2 rounded-lg bg-[var(--color-danger-soft)] text-[var(--color-danger)] text-xs">
                  {outgoingError}
                </div>
              )}

              {outgoingLoading ? (
                <div className="space-y-2">
                  <div className="h-12 rounded-xl skeleton-shimmer" />
                </div>
              ) : outgoingList.length > 0 ? (
                <>
                  {outgoingList.map((req) => {
                    const isBusy = busyIds.has(req.connectionId);
                    return (
                      <div
                        key={req.connectionId}
                        className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)]"
                      >
                        <button
                          type="button"
                          onClick={() => setInspectProfileUserId(req.user?._id)}
                          className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                        >
                          <div className="w-9 h-9 rounded-full overflow-hidden bg-[var(--bg-secondary)] border border-[var(--border-subtle)] flex-center shrink-0">
                            <SafeAvatar
                              src={req.user?.pic}
                              alt={req.user?.username}
                              className="w-full h-full object-cover"
                              fallback={<UserIcon className="w-4 h-4 text-[var(--text-secondary)]" />}
                            />
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-medium text-[var(--text-primary)] truncate">
                              {req.user?.name || req.user?.username}
                            </p>
                            <p className="text-[10px] text-[var(--color-warning)] font-medium">
                              @{req.user?.username} · Pending
                            </p>
                          </div>
                        </button>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleCancelRequest(req.connectionId)}
                          className="shrink-0 px-3 py-1.5 rounded-lg bg-[var(--color-danger-soft)] hover:opacity-90 text-[var(--color-danger)] text-xs font-medium cursor-pointer disabled:opacity-60"
                        >
                          {isBusy ? "Cancelling..." : "Cancel"}
                        </button>
                      </div>
                    );
                  })}
                  <PaginationControls
                    compact
                    pagination={outgoingPagination}
                    loading={outgoingLoading}
                    onPageChange={setOutgoingPage}
                  />
                </>
              ) : (
                <p className="text-xs text-[var(--text-secondary)] px-2 py-4 text-center">
                  No outgoing pending requests.
                </p>
              )}
            </div>
          </div>
        )}
      </div>

      {showCreateGroup && (
        <CreateGroupModal
          onClose={() => setShowCreateGroup(false)}
          onCreated={(newGroup) => {
            setShowCreateGroup(false);
            refreshGroups();
            if (newGroup) setSelectedGroup(newGroup);
          }}
        />
      )}

      {showProfileModal && (
        <ProfileSettingsModal onClose={() => setShowProfileModal(false)} />
      )}

      {showGlobalSearch && (
        <SearchMessagesModal onClose={() => setShowGlobalSearch(false)} />
      )}

      {inspectProfileUserId && (
        <UserProfileModal
          userId={inspectProfileUserId}
          onClose={() => setInspectProfileUserId(null)}
        />
      )}
    </aside>
  );
};

export default SideBar;
