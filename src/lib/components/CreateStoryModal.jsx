import { useState } from "react";
import { X, UploadCloud, Clock, AlertCircle, Send } from "lucide-react";
import { apiClient } from "../../utils/api";

const CreateStoryModal = ({ onClose, onCreated }) => {
  const [file, setFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [isVideo, setIsVideo] = useState(false);
  const [caption, setCaption] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleFileChange = (e) => {
    const selected = e.target.files?.[0];
    if (!selected) return;

    if (!selected.type.startsWith("image/") && !selected.type.startsWith("video/")) {
      setError("Please select an image or short video file.");
      return;
    }
    if (selected.size > 25 * 1024 * 1024) {
      setError("Story media must be under 25 MB.");
      return;
    }

    setError("");
    setFile(selected);
    setIsVideo(selected.type.startsWith("video/"));
    setPreviewUrl(URL.createObjectURL(selected));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!file) {
      setError("Please choose an image or video first.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const formData = new FormData();
      formData.append("media", file);
      formData.append("caption", caption);

      const res = await apiClient.post("/api/v1/stories/create", formData, {
        headers: { "content-type": "multipart/form-data" },
      });
      onCreated(res?.data?.data?.story);
    } catch (err) {
      setError(err?.response?.data?.message || "Failed to publish story.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Create story"
      onClick={onClose}
      className="fixed inset-0 z-50 bg-[var(--bg-overlay)] flex-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="surface-panel rounded-2xl w-full max-w-md p-6 space-y-5 animate-fade-in-scale"
      >
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base font-semibold text-[var(--text-primary)]">
              Create Story
            </h3>
            <p className="text-xs text-[var(--text-secondary)] flex items-center gap-1 mt-0.5">
              <Clock className="w-3.5 h-3.5 text-[var(--color-primary)]" strokeWidth={1.8} />
              Automatically expires after 24 hours
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            title="Close"
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer"
          >
            <X className="w-4 h-4" strokeWidth={1.8} />
          </button>
        </div>

        {error && (
          <div className="flex items-start gap-2 px-3 py-2 rounded-xl bg-[var(--color-danger-soft)] border border-[var(--color-danger)]/30 text-[var(--color-danger)] text-xs">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={2} />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <input
            id="story-media-input"
            type="file"
            accept="image/*,video/*"
            onChange={handleFileChange}
            className="hidden"
          />

          {previewUrl ? (
            <div className="relative rounded-xl overflow-hidden bg-[#1B1513] border border-[var(--border-subtle)] max-h-72 flex-center">
              {isVideo ? (
                <video src={previewUrl} controls className="max-h-72 w-full object-contain" />
              ) : (
                <img src={previewUrl} alt="Story preview" className="max-h-72 w-full object-contain" />
              )}
              <button
                type="button"
                onClick={() => document.getElementById("story-media-input").click()}
                className="absolute top-2.5 right-2.5 px-3 py-1.5 rounded-lg bg-[#211B19]/85 text-[#F5EAE3] text-xs font-medium hover:bg-[#211B19] cursor-pointer"
              >
                Change
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => document.getElementById("story-media-input").click()}
              className="w-full h-48 rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-secondary)] hover:border-[var(--color-primary)] transition-colors flex-center flex-col gap-2 cursor-pointer"
            >
              <UploadCloud className="w-7 h-7 text-[var(--color-primary)]" strokeWidth={1.7} />
              <span className="text-sm font-medium text-[var(--text-primary)]">
                Upload photo or short video
              </span>
              <span className="text-xs text-[var(--text-secondary)]">Max 25 MB</span>
            </button>
          )}

          <input
            type="text"
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            maxLength={220}
            placeholder="Add a caption (optional)..."
            className="w-full input-field rounded-xl px-3.5 py-2.5 text-sm"
          />

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-sm font-medium btn-secondary cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading || !file}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-xl btn-primary text-sm font-medium disabled:opacity-50 cursor-pointer"
            >
              {loading ? (
                <>
                  <span className="w-4 h-4 rounded-full border-2 border-current/30 border-t-current animate-spin" />
                  <span>Posting...</span>
                </>
              ) : (
                <>
                  <Send className="w-4 h-4" strokeWidth={1.8} />
                  <span>Share Story</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default CreateStoryModal;
