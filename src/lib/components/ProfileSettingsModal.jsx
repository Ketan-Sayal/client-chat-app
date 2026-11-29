import { useState } from "react";
import { X, Camera, User as UserIcon, Sun, Moon, Monitor, LogOut, Check, AlertCircle } from "lucide-react";
import { useAuthContext } from "../../context/AuthContext";
import { apiClient } from "../../utils/api";

const ProfileSettingsModal = ({ onClose }) => {
  const { user, setUser, themePreference, setThemePreference, logout } = useAuthContext();
  const [name, setName] = useState(user?.name || "");
  const [username, setUsername] = useState(user?.username || "");
  const [bio, setBio] = useState(user?.bio || "");
  const [showLastSeen, setShowLastSeen] = useState(user?.showLastSeen !== false);
  const [picFile, setPicFile] = useState(null);
  const [picPreview, setPicPreview] = useState(user?.pic || "");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const handleSave = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    setSuccess("");
    try {
      const formData = new FormData();
      formData.append("name", name.trim());
      formData.append("username", username.trim());
      formData.append("bio", bio.trim());
      formData.append("showLastSeen", String(showLastSeen));
      if (picFile) {
        formData.append("pic", picFile);
      }

      const res = await apiClient.patch("/api/v1/users/profile", formData, {
        headers: { "content-type": "multipart/form-data" },
      });
      if (res?.data?.data?.user) {
        setUser(res.data.data.user);
      }
      setSuccess("Profile updated!");
    } catch (err) {
      setError(err?.response?.data?.message || "Failed to update profile.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Profile and settings"
      className="fixed inset-0 z-50 bg-[var(--bg-overlay)] flex-center p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="surface-panel rounded-2xl w-full max-w-md p-6 space-y-5 animate-fade-in-scale max-h-[92dvh] overflow-y-auto scrollbar"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-base font-semibold text-[var(--text-primary)]">
            Profile &amp; Settings
          </h3>
          <button
            type="button"
            onClick={onClose}
            title="Close"
            aria-label="Close modal"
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
        {success && (
          <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-[var(--color-success-soft)] border border-[var(--color-success)]/30 text-[var(--color-success)] text-xs">
            <Check className="w-4 h-4 shrink-0" />
            <span>{success}</span>
          </div>
        )}

        <form onSubmit={handleSave} className="space-y-4">
          <div className="flex flex-col items-center gap-2">
            <input
              id="profile-pic-edit"
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  setPicFile(file);
                  setPicPreview(URL.createObjectURL(file));
                }
              }}
            />
            <button
              type="button"
              onClick={() => document.getElementById("profile-pic-edit").click()}
              title="Change profile photo"
              className="relative group w-20 h-20 rounded-full overflow-hidden border border-[var(--border-strong)] bg-[var(--bg-secondary)] flex-center cursor-pointer"
            >
              {picPreview ? (
                <img src={picPreview} alt={user?.username} className="w-full h-full object-cover" />
              ) : (
                <UserIcon className="w-8 h-8 text-[var(--text-muted)]" />
              )}
              <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex-center">
                <Camera className="w-5 h-5 text-white" />
              </div>
            </button>
            <span className="text-xs text-[var(--text-secondary)]">{user?.email}</span>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[var(--text-secondary)]">
              Full Name
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={80}
              placeholder="Your display name"
              className="w-full input-field rounded-xl px-3.5 py-2 text-sm"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[var(--text-secondary)]">
              Username
            </label>
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full input-field rounded-xl px-3.5 py-2 text-sm"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[var(--text-secondary)]">
              Status / Bio
            </label>
            <input
              type="text"
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              maxLength={200}
              placeholder="Hey there! I am using VidChat."
              className="w-full input-field rounded-xl px-3.5 py-2 text-sm"
            />
          </div>

          <label className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] cursor-pointer">
            <div>
              <p className="text-xs font-semibold text-[var(--text-primary)]">
                Show Last Seen
              </p>
              <p className="text-[11px] text-[var(--text-secondary)]">
                Allow connected users to view when you were last online
              </p>
            </div>
            <input
              type="checkbox"
              checked={showLastSeen}
              onChange={(e) => setShowLastSeen(e.target.checked)}
              className="w-4 h-4 accent-[var(--color-primary)] cursor-pointer"
            />
          </label>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 rounded-xl btn-primary text-sm font-medium cursor-pointer disabled:opacity-60"
          >
            {loading ? "Saving..." : "Save Profile"}
          </button>
        </form>

        {/* Appearance / Theme Selector */}
        <div className="pt-3 border-t border-[var(--border-subtle)] space-y-2">
          <p className="text-xs font-medium text-[var(--text-secondary)]">Theme Appearance</p>
          <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)]">
            {[
              { id: "light", label: "Light", iconEl: <Sun className="w-3.5 h-3.5" /> },
              { id: "dark", label: "Dark", iconEl: <Moon className="w-3.5 h-3.5" /> },
              { id: "system", label: "System", iconEl: <Monitor className="w-3.5 h-3.5" /> },
            ].map(({ id, label, iconEl }) => {
              const active = themePreference === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setThemePreference(id)}
                  className={`py-1.5 px-2 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                    active
                      ? "bg-[var(--color-primary)] text-[var(--text-on-primary)]"
                      : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  {iconEl}
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Account Sign Out */}
        <div className="pt-2 border-t border-[var(--border-subtle)] flex items-center justify-end">
          <button
            type="button"
            onClick={() => {
              onClose();
              logout();
            }}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[var(--color-danger-soft)] hover:opacity-90 text-[var(--color-danger)] text-xs font-medium cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>
    </div>
  );
};

export default ProfileSettingsModal;
