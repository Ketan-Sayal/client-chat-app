import { useEffect, useRef, useState } from "react";
import {
  X,
  Shield,
  Users,
  EyeOff,
  Lock,
  Globe,
  UserX,
  Check,
  Search,
  AlertCircle,
} from "lucide-react";
import { apiClient } from "../../utils/api";
import SafeAvatar from "./SafeAvatar";
import PaginationControls from "./PaginationControls";

const VISIBILITY_OPTIONS = [
  {
    id: "connections",
    label: "All Connections",
    desc: "Every mutually connected friend can view your stories.",
    icon: Users,
  },
  {
    id: "public",
    label: "Public to Peers",
    desc: "Visible to all eligible connections in VidChat.",
    icon: Globe,
  },
  {
    id: "exclude",
    label: "Hide From Selected",
    desc: "Share with connections except specific hidden people.",
    icon: EyeOff,
  },
  {
    id: "custom",
    label: "Close Friends / Custom",
    desc: "Only selected connections can view your stories.",
    icon: Shield,
  },
  {
    id: "private",
    label: "Only Me",
    desc: "Visible strictly to you on your own devices.",
    icon: Lock,
  },
];

const StoryPrivacyModal = ({ onClose, onSaved }) => {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [visibility, setVisibility] = useState("connections");
  const [hiddenFrom, setHiddenFrom] = useState([]);
  const [allowedUsers, setAllowedUsers] = useState([]);
  const [blockedUsers, setBlockedUsers] = useState([]);
  const [applyToActive, setApplyToActive] = useState(true);
  const [busyBlockId, setBusyBlockId] = useState("");

  // Paginated connections list for audience selection & blocking
  const [peerSearch, setPeerSearch] = useState("");
  const [peerPage, setPeerPage] = useState(1);
  const [connections, setConnections] = useState([]);
  const [peerPagination, setPeerPagination] = useState(null);
  const [loadingPeers, setLoadingPeers] = useState(false);
  const peerAbortRef = useRef(null);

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
        setBlockedUsers(data.blockedUsers || []);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err?.response?.data?.message || "Failed to load privacy settings.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    setPeerPage(1);
  }, [peerSearch]);

  useEffect(() => {
    const timer = setTimeout(async () => {
      peerAbortRef.current?.abort();
      const ctrl = new AbortController();
      peerAbortRef.current = ctrl;
      setLoadingPeers(true);
      try {
        const res = await apiClient.get("/api/v1/users/all", {
          params: {
            page: peerPage,
            limit: 10,
            ...(peerSearch.trim() ? { search: peerSearch.trim() } : {}),
          },
          signal: ctrl.signal,
        });
        const data = res?.data?.data || {};
        setConnections(data.users || []);
        setPeerPagination(data.pagination || null);
      } catch (err) {
        if (err?.code !== "ERR_CANCELED" && err?.name !== "CanceledError") {
          setError(err?.response?.data?.message || "Failed to load connections.");
        }
      } finally {
        setLoadingPeers(false);
      }
    }, 200);

    return () => {
      clearTimeout(timer);
      peerAbortRef.current?.abort();
    };
  }, [peerPage, peerSearch]);

  const toggleIdInList = (listSetter, targetId) => {
    listSetter((prev) =>
      prev.includes(targetId) ? prev.filter((id) => id !== targetId) : [...prev, targetId]
    );
  };

  const handleToggleBlock = async (person, isCurrentlyBlocked) => {
    const uid = person?._id?.toString();
    if (!uid || busyBlockId) return;
    setBusyBlockId(uid);
    setError("");
    try {
      if (isCurrentlyBlocked) {
        await apiClient.delete(`/api/v1/stories/block/${uid}`);
        setBlockedUsers((prev) => prev.filter((u) => u._id?.toString() !== uid));
      } else {
        await apiClient.post(`/api/v1/stories/block/${uid}`);
        setBlockedUsers((prev) =>
          prev.some((u) => u._id?.toString() === uid) ? prev : [...prev, person]
        );
      }
      onSaved?.();
    } catch (err) {
      setError(err?.response?.data?.message || "Could not update block status.");
    } finally {
      setBusyBlockId("");
    }
  };

  const handleSave = async () => {
    setSaving(true);
    setError("");
    try {
      await apiClient.put("/api/v1/stories/privacy", {
        visibility,
        hiddenFrom,
        allowedUsers,
        applyToActive,
      });
      onSaved?.();
      onClose();
    } catch (err) {
      setError(err?.response?.data?.message || "Failed to save story privacy settings.");
    } finally {
      setSaving(false);
    }
  };

  const blockedSet = new Set(blockedUsers.map((u) => u._id?.toString()));

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Story privacy settings"
      onClick={onClose}
      className="fixed inset-0 z-50 bg-[var(--bg-overlay)] flex-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="surface-panel rounded-2xl w-full max-w-lg max-h-[90dvh] flex flex-col overflow-hidden animate-fade-in-scale"
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border-subtle)] shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[var(--color-accent-soft)] text-[var(--color-primary)] flex-center">
              <Shield className="w-4 h-4" strokeWidth={2} />
            </div>
            <div>
              <h3 className="text-base font-semibold text-[var(--text-primary)]">Story Privacy</h3>
              <p className="text-[11px] text-[var(--text-secondary)]">
                Control who can view your stories &amp; manage blocked users
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close story privacy"
            className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto scrollbar p-6 space-y-5">
          {error && (
            <div className="flex items-start gap-2 px-3 py-2 rounded-xl bg-[var(--color-danger-soft)] border border-[var(--color-danger)]/30 text-[var(--color-danger)] text-xs">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {loading ? (
            <div className="space-y-3">
              <div className="h-14 rounded-xl skeleton-shimmer" />
              <div className="h-14 rounded-xl skeleton-shimmer" />
              <div className="h-14 rounded-xl skeleton-shimmer" />
            </div>
          ) : (
            <>
              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                  Default Audience
                </p>
                <div className="space-y-2">
                  {VISIBILITY_OPTIONS.map((opt) => {
                    const Icon = opt.icon;
                    const active = visibility === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setVisibility(opt.id)}
                        className={`w-full text-left p-3 rounded-xl border flex items-center gap-3 transition-colors cursor-pointer ${
                          active
                            ? "bg-[var(--color-accent-soft)] border-[var(--color-primary)]"
                            : "bg-[var(--bg-surface)] border-[var(--border-subtle)] hover:border-[var(--border-strong)]"
                        }`}
                      >
                        <div
                          className={`w-8 h-8 rounded-lg flex-center shrink-0 ${
                            active
                              ? "bg-[var(--color-primary)] text-[var(--text-on-primary)]"
                              : "bg-[var(--bg-secondary)] text-[var(--text-secondary)]"
                          }`}
                        >
                          <Icon className="w-4 h-4" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium text-[var(--text-primary)]">
                            {opt.label}
                          </p>
                          <p className="text-[11px] text-[var(--text-secondary)]">{opt.desc}</p>
                        </div>
                        {active && <Check className="w-4 h-4 text-[var(--color-primary)] shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {(visibility === "exclude" || visibility === "custom") && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                    {visibility === "exclude"
                      ? `Hide Stories From (${hiddenFrom.length} selected)`
                      : `Allow Only (${allowedUsers.length} selected)`}
                  </p>
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
                    <input
                      type="text"
                      value={peerSearch}
                      onChange={(e) => setPeerSearch(e.target.value)}
                      placeholder="Search connections..."
                      className="w-full input-field rounded-xl pl-8 pr-3 py-1.5 text-xs"
                    />
                  </div>
                  <div className="max-h-40 overflow-y-auto scrollbar rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] divide-y divide-[var(--border-subtle)]">
                    {loadingPeers ? (
                      <div className="p-2"><div className="h-9 rounded-lg skeleton-shimmer" /></div>
                    ) : connections.length > 0 ? (
                      connections.map((peer) => {
                        const pid = peer._id?.toString();
                        const selected =
                          visibility === "exclude"
                            ? hiddenFrom.includes(pid)
                            : allowedUsers.includes(pid);
                        return (
                          <button
                            key={pid}
                            type="button"
                            onClick={() =>
                              toggleIdInList(
                                visibility === "exclude" ? setHiddenFrom : setAllowedUsers,
                                pid
                              )
                            }
                            className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left hover:bg-[var(--bg-hover)] cursor-pointer"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <SafeAvatar
                                src={peer.pic}
                                alt={peer.username}
                                className="w-7 h-7 rounded-full object-cover"
                              />
                              <span className="text-xs font-medium text-[var(--text-primary)] truncate">
                                {peer.name || peer.username}
                              </span>
                            </div>
                            <span
                              className={`w-5 h-5 rounded-md flex-center border text-[11px] ${
                                selected
                                  ? "bg-[var(--color-primary)] border-[var(--color-primary)] text-[var(--text-on-primary)]"
                                  : "border-[var(--border-strong)]"
                              }`}
                            >
                              {selected && <Check className="w-3 h-3" />}
                            </span>
                          </button>
                        );
                      })
                    ) : (
                      <p className="text-xs text-[var(--text-secondary)] p-3 text-center">
                        No connections found.
                      </p>
                    )}
                  </div>
                  <PaginationControls
                    compact
                    pagination={peerPagination}
                    loading={loadingPeers}
                    onPageChange={setPeerPage}
                  />
                </div>
              )}

              <label className="flex items-center gap-2.5 text-xs text-[var(--text-primary)] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={applyToActive}
                  onChange={(e) => setApplyToActive(e.target.checked)}
                  className="accent-[var(--color-primary)] w-4 h-4 rounded"
                />
                <span>Also apply audience setting to my currently active stories</span>
              </label>

              {/* Blocked Users Management */}
              <div className="space-y-2 pt-2 border-t border-[var(--border-subtle)]">
                <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)] flex items-center gap-1.5">
                  <UserX className="w-3.5 h-3.5" />
                  <span>Story Blocks ({blockedUsers.length})</span>
                </p>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  Blocked connections cannot view any of your stories and their stories are hidden from your feed.
                </p>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
                  <input
                    type="text"
                    value={peerSearch}
                    onChange={(e) => setPeerSearch(e.target.value)}
                    placeholder="Find connection to block or unblock..."
                    className="w-full input-field rounded-xl pl-8 pr-3 py-1.5 text-xs"
                  />
                </div>
                <div className="max-h-40 overflow-y-auto scrollbar rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] divide-y divide-[var(--border-subtle)]">
                  {loadingPeers ? (
                    <div className="p-2"><div className="h-9 rounded-lg skeleton-shimmer" /></div>
                  ) : connections.length > 0 ? (
                    connections.map((peer) => {
                      const pid = peer._id?.toString();
                      const isBlocked = blockedSet.has(pid);
                      return (
                        <div
                          key={pid}
                          className="px-3 py-2 flex items-center justify-between gap-2"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <SafeAvatar
                              src={peer.pic}
                              alt={peer.username}
                              className="w-7 h-7 rounded-full object-cover"
                            />
                            <span className="text-xs font-medium text-[var(--text-primary)] truncate">
                              {peer.username}
                            </span>
                          </div>
                          <button
                            type="button"
                            disabled={busyBlockId === pid}
                            onClick={() => handleToggleBlock(peer, isBlocked)}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer transition-colors disabled:opacity-50 ${
                              isBlocked
                                ? "btn-secondary text-[var(--text-primary)]"
                                : "bg-[var(--color-danger-soft)] text-[var(--color-danger)] hover:opacity-90"
                            }`}
                          >
                            {busyBlockId === pid ? "..." : isBlocked ? "Unblock" : "Block"}
                          </button>
                        </div>
                      );
                    })
                  ) : (
                    <p className="text-xs text-[var(--text-secondary)] p-3 text-center">
                      No connections found.
                    </p>
                  )}
                </div>
                <PaginationControls
                  compact
                  pagination={peerPagination}
                  loading={loadingPeers}
                  onPageChange={setPeerPage}
                />
              </div>
            </>
          )}
        </div>

        <div className="px-6 py-4 border-t border-[var(--border-subtle)] flex items-center justify-end gap-2 shrink-0 bg-[var(--bg-header)]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-sm font-medium btn-secondary cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={loading || saving}
            onClick={handleSave}
            className="px-5 py-2 rounded-xl btn-primary text-sm font-medium disabled:opacity-50 cursor-pointer"
          >
            {saving ? "Saving..." : "Save Privacy"}
          </button>
        </div>
      </div>
    </div>
  );
};

export default StoryPrivacyModal;
