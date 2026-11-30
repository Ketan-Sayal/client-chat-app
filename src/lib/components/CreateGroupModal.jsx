import { useEffect, useRef, useState } from "react";
import { X, Users, Camera, Check, Search, AlertCircle } from "lucide-react";
import { apiClient } from "../../utils/api";
import PaginationControls from "./PaginationControls";

const CreateGroupModal = ({ onClose, onCreated }) => {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [avatarFile, setAvatarFile] = useState(null);
  const [avatarPreview, setAvatarPreview] = useState("");
  const [selectedIds, setSelectedIds] = useState([]);
  const [memberSearch, setMemberSearch] = useState("");
  const [page, setPage] = useState(1);
  const [usersList, setUsersList] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [fetchingUsers, setFetchingUsers] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const abortRef = useRef(null);

  useEffect(() => {
    setPage(1);
  }, [memberSearch]);

  useEffect(() => {
    const timer = setTimeout(async () => {
      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      setFetchingUsers(true);
      try {
        const res = await apiClient.get("/api/v1/users/all", {
          params: {
            page,
            limit: 12,
            ...(memberSearch.trim() ? { search: memberSearch.trim() } : {}),
          },
          signal: ctrl.signal,
        });
        const data = res?.data?.data || {};
        setUsersList(data.users || []);
        setPagination(data.pagination || null);
      } catch (err) {
        if (err?.code !== "ERR_CANCELED" && err?.name !== "CanceledError") {
          setError(err?.response?.data?.message || "Failed to load connected contacts.");
        }
      } finally {
        setFetchingUsers(false);
      }
    }, 200);

    return () => {
      clearTimeout(timer);
      abortRef.current?.abort();
    };
  }, [page, memberSearch]);

  const toggleMember = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!name.trim()) {
      setError("Group name is required.");
      return;
    }
    if (selectedIds.length === 0) {
      setError("Select at least one member.");
      return;
    }

    setLoading(true);
    setError("");
    try {
      const formData = new FormData();
      formData.append("name", name.trim());
      formData.append("description", description.trim());
      formData.append("members", JSON.stringify(selectedIds));
      if (avatarFile) {
        formData.append("avatar", avatarFile);
      }

      const res = await apiClient.post("/api/v1/groups/create", formData, {
        headers: { "content-type": "multipart/form-data" },
      });
      onCreated(res?.data?.data?.group);
    } catch (err) {
      setError(err?.response?.data?.message || "Failed to create group.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Create group"
      onClick={onClose}
      className="fixed inset-0 z-50 bg-[var(--bg-overlay)] flex-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="surface-panel rounded-2xl w-full max-w-lg p-6 space-y-4 max-h-[90dvh] flex flex-col animate-fade-in-scale"
      >
        <div className="flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[var(--color-accent-soft)] text-[var(--color-primary)] flex-center">
              <Users className="w-5 h-5" strokeWidth={1.8} />
            </div>
            <div>
              <h3 className="text-base font-semibold text-[var(--text-primary)]">
                New Group Chat
              </h3>
              <p className="text-xs text-[var(--text-secondary)]">
                Add connected members, name, and icon
              </p>
            </div>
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

        <form onSubmit={handleSubmit} className="space-y-4 overflow-y-auto scrollbar pr-1">
          <div className="flex items-center gap-4">
            <input
              id="group-avatar-input"
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  setAvatarFile(file);
                  setAvatarPreview(URL.createObjectURL(file));
                }
              }}
            />
            <button
              type="button"
              onClick={() => document.getElementById("group-avatar-input").click()}
              title="Upload group avatar"
              aria-label="Upload group avatar"
              className="w-16 h-16 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-strong)] flex-center overflow-hidden shrink-0 hover:border-[var(--color-primary)] cursor-pointer transition-colors"
            >
              {avatarPreview ? (
                <img src={avatarPreview} alt="Group avatar" className="w-full h-full object-cover" />
              ) : (
                <Camera className="w-5 h-5 text-[var(--text-secondary)]" strokeWidth={1.8} />
              )}
            </button>

            <div className="flex-1 space-y-2">
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Group name *"
                maxLength={80}
                className="w-full input-field rounded-xl px-3.5 py-2 text-sm"
              />
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Description (optional)"
                maxLength={300}
                className="w-full input-field rounded-xl px-3.5 py-1.5 text-xs"
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[var(--text-secondary)]">
                Select Members ({selectedIds.length} selected)
              </span>
              {pagination?.totalItems > 0 && (
                <span className="text-[11px] text-[var(--text-muted)]">
                  {pagination.totalItems} contacts
                </span>
              )}
            </div>
            <div className="relative">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                type="text"
                value={memberSearch}
                onChange={(e) => setMemberSearch(e.target.value)}
                placeholder="Search connected contacts..."
                className="w-full input-field rounded-xl pl-9 pr-3 py-2 text-xs"
              />
            </div>

            <div className="max-h-48 overflow-y-auto scrollbar space-y-1 border border-[var(--border-subtle)] rounded-xl p-2 bg-[var(--bg-secondary)]">
              {fetchingUsers ? (
                <div className="space-y-1.5 py-1">
                  <div className="h-10 rounded-lg skeleton-shimmer" />
                  <div className="h-10 rounded-lg skeleton-shimmer" />
                </div>
              ) : usersList.length > 0 ? (
                usersList.map((u) => {
                  const selected = selectedIds.includes(u._id);
                  return (
                    <button
                      key={u._id}
                      type="button"
                      onClick={() => toggleMember(u._id)}
                      className={`w-full flex items-center justify-between gap-3 px-3 py-2 rounded-lg text-left cursor-pointer transition-colors ${
                        selected
                          ? "bg-[var(--bg-surface)] border border-[var(--color-primary)]/45"
                          : "hover:bg-[var(--bg-hover)] border border-transparent"
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-medium text-[var(--text-primary)] truncate">
                          {u.name || u.username}
                        </p>
                        <p className="text-[11px] text-[var(--text-secondary)] truncate">
                          @{u.username}
                        </p>
                      </div>
                      <div
                        className={`w-5 h-5 rounded-md flex-center border ${
                          selected
                            ? "bg-[var(--color-primary)] border-[var(--color-primary)] text-[var(--text-on-primary)]"
                            : "border-[var(--border-strong)]"
                        }`}
                      >
                        {selected && <Check className="w-3.5 h-3.5" strokeWidth={2.5} />}
                      </div>
                    </button>
                  );
                })
              ) : (
                <p className="text-xs text-[var(--text-secondary)] text-center py-6">
                  No connected users found.
                </p>
              )}
            </div>

            <PaginationControls
              compact
              pagination={pagination}
              loading={fetchingUsers}
              onPageChange={setPage}
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-sm font-medium btn-secondary cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-5 py-2 rounded-xl btn-primary text-sm font-medium disabled:opacity-60 cursor-pointer"
            >
              {loading ? "Creating..." : "Create Group"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default CreateGroupModal;
