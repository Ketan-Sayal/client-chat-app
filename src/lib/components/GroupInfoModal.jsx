import { useCallback, useEffect, useRef, useState } from "react";
import {
  X,
  Users,
  Shield,
  UserPlus,
  UserMinus,
  Camera,
  LogOut,
  Check,
  Search,
  AlertCircle,
} from "lucide-react";
import { apiClient } from "../../utils/api";
import { useAuthContext } from "../../context/AuthContext";
import PaginationControls from "./PaginationControls";

const GroupInfoModal = ({ group, onClose, onGroupUpdated, onLeftGroup }) => {
  const { user } = useAuthContext();
  const [name, setName] = useState(group?.name || "");
  const [description, setDescription] = useState(group?.description || "");
  const [avatarFile, setAvatarFile] = useState(null);
  const [avatarPreview, setAvatarPreview] = useState(group?.avatar || "");
  const [showAddMembers, setShowAddMembers] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  // Paginated group members state
  const [membersSearch, setMembersSearch] = useState("");
  const [membersPage, setMembersPage] = useState(1);
  const [pagedMembers, setPagedMembers] = useState([]);
  const [membersPagination, setMembersPagination] = useState(null);
  const [loadingMembers, setLoadingMembers] = useState(false);

  // Paginated connectable users state for "Add Members"
  const [addSearch, setAddSearch] = useState("");
  const [addPage, setAddPage] = useState(1);
  const [connectableUsers, setConnectableUsers] = useState([]);
  const [addPagination, setAddPagination] = useState(null);
  const [loadingCandidates, setLoadingCandidates] = useState(false);

  const membersAbortRef = useRef(null);
  const addAbortRef = useRef(null);

  const fetchMembersPage = useCallback(async () => {
    if (!group?._id) return;
    membersAbortRef.current?.abort();
    const ctrl = new AbortController();
    membersAbortRef.current = ctrl;
    setLoadingMembers(true);
    try {
      const res = await apiClient.get(`/api/v1/groups/${group._id}/members`, {
        params: {
          page: membersPage,
          limit: 10,
          ...(membersSearch.trim() ? { search: membersSearch.trim() } : {}),
        },
        signal: ctrl.signal,
      });
      const data = res?.data?.data || {};
      setPagedMembers(data.members || []);
      setMembersPagination(data.pagination || null);
    } catch (err) {
      if (err?.code !== "ERR_CANCELED" && err?.name !== "CanceledError") {
        setError(err?.response?.data?.message || "Failed to load group members.");
      }
    } finally {
      setLoadingMembers(false);
    }
  }, [group?._id, membersPage, membersSearch]);

  useEffect(() => {
    setMembersPage(1);
  }, [membersSearch, group?._id]);

  useEffect(() => {
    const timer = setTimeout(fetchMembersPage, 180);
    return () => {
      clearTimeout(timer);
      membersAbortRef.current?.abort();
    };
  }, [fetchMembersPage, group?.members?.length, group?.admins?.length]);

  useEffect(() => {
    setAddPage(1);
  }, [addSearch]);

  useEffect(() => {
    if (!showAddMembers) return;
    const timer = setTimeout(async () => {
      addAbortRef.current?.abort();
      const ctrl = new AbortController();
      addAbortRef.current = ctrl;
      setLoadingCandidates(true);
      try {
        const res = await apiClient.get("/api/v1/users/all", {
          params: {
            page: addPage,
            limit: 10,
            ...(addSearch.trim() ? { search: addSearch.trim() } : {}),
          },
          signal: ctrl.signal,
        });
        const data = res?.data?.data || {};
        setConnectableUsers(data.users || []);
        setAddPagination(data.pagination || null);
      } catch (err) {
        if (err?.code !== "ERR_CANCELED" && err?.name !== "CanceledError") {
          setError(err?.response?.data?.message || "Failed to load connections.");
        }
      } finally {
        setLoadingCandidates(false);
      }
    }, 180);

    return () => {
      clearTimeout(timer);
      addAbortRef.current?.abort();
    };
  }, [showAddMembers, addPage, addSearch]);

  if (!group) return null;

  const isAdmin = group.admins?.some(
    (a) => (a._id || a)?.toString() === user?._id?.toString()
  );

  const memberIdsSet = new Set(group.members?.map((m) => (m._id || m)?.toString()));
  const nonMembers = connectableUsers.filter((u) => !memberIdsSet.has(u._id?.toString()));

  const handleSaveDetails = async (e) => {
    e.preventDefault();
    if (!isAdmin) return;
    setLoading(true);
    setError("");
    try {
      const formData = new FormData();
      formData.append("name", name.trim());
      formData.append("description", description.trim());
      if (avatarFile) formData.append("avatar", avatarFile);
      const res = await apiClient.patch(`/api/v1/groups/${group._id}`, formData, {
        headers: { "content-type": "multipart/form-data" },
      });
      onGroupUpdated(res?.data?.data?.group);
    } catch (err) {
      setError(err?.response?.data?.message || "Failed to update group.");
    } finally {
      setLoading(false);
    }
  };

  const handleAddMember = async (memberId) => {
    setError("");
    try {
      const res = await apiClient.post(`/api/v1/groups/${group._id}/members`, {
        memberIds: [memberId],
      });
      onGroupUpdated(res?.data?.data?.group);
    } catch (err) {
      setError(err?.response?.data?.message || "Failed to add member.");
    }
  };

  const handleRemoveMember = async (memberId) => {
    setError("");
    try {
      const res = await apiClient.delete(`/api/v1/groups/${group._id}/members/${memberId}`);
      if (memberId === user?._id || res?.data?.data?.deletedGroupId) {
        onLeftGroup(group._id);
      } else {
        onGroupUpdated(res?.data?.data?.group);
      }
    } catch (err) {
      setError(err?.response?.data?.message || "Failed to remove member.");
    }
  };

  const handleToggleAdmin = async (memberId) => {
    setError("");
    try {
      const res = await apiClient.patch(`/api/v1/groups/${group._id}/admins/${memberId}`);
      onGroupUpdated(res?.data?.data?.group);
    } catch (err) {
      setError(err?.response?.data?.message || "Failed to update admin role.");
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Group info and management"
      onClick={onClose}
      className="fixed inset-0 z-50 bg-[var(--bg-overlay)] flex-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="surface-panel rounded-2xl w-full max-w-lg p-6 space-y-4 max-h-[90dvh] flex flex-col animate-fade-in-scale"
      >
        <div className="flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <Users className="w-5 h-5 text-[var(--color-primary)]" strokeWidth={1.8} />
            <h3 className="text-base font-semibold text-[var(--text-primary)]">
              Group Settings
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            title="Close"
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div className="flex items-start gap-2 px-3 py-2 rounded-xl bg-[var(--color-danger-soft)] border border-[var(--color-danger)]/30 text-[var(--color-danger)] text-xs shrink-0">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <div className="overflow-y-auto scrollbar space-y-5 pr-1">
          {/* Group Info Form */}
          <form onSubmit={handleSaveDetails} className="space-y-3">
            <div className="flex items-center gap-4">
              <input
                id="edit-group-avatar"
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) {
                    setAvatarFile(f);
                    setAvatarPreview(URL.createObjectURL(f));
                  }
                }}
              />
              <button
                type="button"
                disabled={!isAdmin}
                onClick={() => isAdmin && document.getElementById("edit-group-avatar").click()}
                title={isAdmin ? "Change group avatar" : "Group avatar"}
                className={`w-16 h-16 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-strong)] flex-center overflow-hidden shrink-0 ${
                  isAdmin ? "cursor-pointer hover:border-[var(--color-primary)]" : "cursor-default"
                }`}
              >
                {avatarPreview ? (
                  <img src={avatarPreview} alt={group.name} className="w-full h-full object-cover" />
                ) : (
                  <Camera className="w-5 h-5 text-[var(--text-secondary)]" />
                )}
              </button>

              <div className="flex-1 space-y-2">
                <input
                  type="text"
                  value={name}
                  disabled={!isAdmin}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full input-field rounded-xl px-3.5 py-2 text-sm font-medium disabled:opacity-75"
                />
                <input
                  type="text"
                  value={description}
                  disabled={!isAdmin}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder={isAdmin ? "Group description..." : "No description"}
                  className="w-full input-field rounded-xl px-3.5 py-1.5 text-xs disabled:opacity-75"
                />
              </div>
            </div>

            {isAdmin && (
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={loading}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl btn-primary text-xs font-medium cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{loading ? "Saving..." : "Save Changes"}</span>
                </button>
              </div>
            )}
          </form>

          {/* Paginated Members List */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                Members ({membersPagination?.totalItems ?? group.members?.length ?? 0})
              </span>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => setShowAddMembers((v) => !v)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--color-primary)] hover:underline cursor-pointer"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>{showAddMembers ? "Done" : "Add Members"}</span>
                </button>
              )}
            </div>

            {showAddMembers && isAdmin && (
              <div className="p-2.5 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] space-y-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
                  <input
                    type="text"
                    value={addSearch}
                    onChange={(e) => setAddSearch(e.target.value)}
                    placeholder="Search connections to add..."
                    className="w-full input-field rounded-lg pl-8 pr-3 py-1.5 text-xs"
                  />
                </div>
                <div className="max-h-36 overflow-y-auto scrollbar space-y-1">
                  {loadingCandidates ? (
                    <div className="h-10 rounded-lg skeleton-shimmer" />
                  ) : nonMembers.length > 0 ? (
                    nonMembers.map((u) => (
                      <div
                        key={u._id}
                        className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg hover:bg-[var(--bg-hover)]"
                      >
                        <span className="text-xs text-[var(--text-primary)] truncate">
                          {u.username}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleAddMember(u._id)}
                          className="px-2.5 py-1 rounded-lg btn-primary text-[11px] font-medium cursor-pointer"
                        >
                          Add
                        </button>
                      </div>
                    ))
                  ) : (
                    <p className="text-xs text-[var(--text-secondary)] text-center py-2">
                      No additional connections found on this page.
                    </p>
                  )}
                </div>
                <PaginationControls
                  compact
                  pagination={addPagination}
                  loading={loadingCandidates}
                  onPageChange={setAddPage}
                />
              </div>
            )}

            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                type="text"
                value={membersSearch}
                onChange={(e) => setMembersSearch(e.target.value)}
                placeholder="Filter group members..."
                className="w-full input-field rounded-xl pl-8 pr-3 py-1.5 text-xs"
              />
            </div>

            <div className="space-y-1.5">
              {loadingMembers ? (
                <div className="space-y-1.5">
                  <div className="h-11 rounded-xl skeleton-shimmer" />
                  <div className="h-11 rounded-xl skeleton-shimmer" />
                </div>
              ) : pagedMembers.length > 0 ? (
                pagedMembers.map((m) => {
                  const mId = (m._id || m)?.toString();
                  const memberIsAdmin = Boolean(m.isAdmin);
                  const isSelf = mId === user?._id?.toString();

                  return (
                    <div
                      key={mId}
                      className="flex items-center justify-between gap-3 px-3 py-2 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)]"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <p className="text-xs font-medium text-[var(--text-primary)] truncate">
                            {m.username || "Member"} {isSelf && "(You)"}
                          </p>
                          {memberIsAdmin && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-[var(--color-accent-soft)] text-[var(--color-primary)] text-[10px] font-semibold">
                              <Shield className="w-2.5 h-2.5" /> Admin
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-[var(--text-secondary)] truncate">{m.email}</p>
                      </div>

                      {isAdmin && !isSelf && (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleToggleAdmin(mId)}
                            title={memberIsAdmin ? "Remove admin" : "Make admin"}
                            aria-label={memberIsAdmin ? "Remove admin" : "Make admin"}
                            className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--color-primary)] hover:bg-[var(--bg-hover)] cursor-pointer"
                          >
                            <Shield className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveMember(mId)}
                            title="Remove member"
                            aria-label="Remove member"
                            className="p-1.5 rounded-lg text-[var(--color-danger)] hover:bg-[var(--color-danger-soft)] cursor-pointer"
                          >
                            <UserMinus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })
              ) : (
                <p className="text-xs text-[var(--text-secondary)] text-center py-4">
                  No members match your filter.
                </p>
              )}
            </div>

            <PaginationControls
              compact
              pagination={membersPagination}
              loading={loadingMembers}
              onPageChange={setMembersPage}
            />
          </div>
        </div>

        <div className="pt-2 border-t border-[var(--border-subtle)] flex justify-between items-center shrink-0">
          <button
            type="button"
            onClick={() => handleRemoveMember(user?._id)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--color-danger-soft)] hover:opacity-90 text-[var(--color-danger)] text-xs font-medium cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Leave Group</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-medium btn-secondary cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};

export default GroupInfoModal;
