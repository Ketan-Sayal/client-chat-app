import { Navigate, Outlet } from "react-router-dom";
import { Video, Shield, Zap, Sun, Moon } from "lucide-react";
import image from "../assets/form-image.jpg";
import { useAuthContext } from "../context/AuthContext";

const AuthLayout = () => {
  const { user, theme, toggleTheme } = useAuthContext();
  if (user) return <Navigate to="/" />;

  return (
    <div className="min-h-dvh w-full flex flex-col xl:flex-row overflow-x-hidden bg-[var(--bg-app)] text-[var(--text-primary)]">
      {/* Left Column: Auth Form Area */}
      <div className="w-full xl:w-1/2 min-h-dvh flex flex-col justify-between gap-6 p-5 sm:p-8 lg:px-14 lg:py-8">
        {/* Brand Header */}
        <div className="flex items-center justify-between gap-3 animate-fade-in-up">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[var(--color-primary)] text-[var(--text-on-primary)] flex-center shadow-sm">
              <Video className="w-4 h-4" strokeWidth={2} />
            </div>
            <div>
              <span className="font-semibold text-lg tracking-tight text-[var(--text-primary)]">
                VidChat
              </span>
              <p className="text-[11px] uppercase tracking-wider text-[var(--text-secondary)] font-medium">
                Private Messaging &amp; Video
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={toggleTheme}
            title={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
            aria-label="Toggle theme"
            className="p-2 rounded-xl btn-secondary text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            {theme === "dark" ? (
              <Sun className="w-4 h-4" strokeWidth={1.8} />
            ) : (
              <Moon className="w-4 h-4" strokeWidth={1.8} />
            )}
          </button>
        </div>

        {/* Form Card Container */}
        <div className="w-full max-w-md mx-auto my-auto py-2 animate-fade-in-up">
          <Outlet />
        </div>

        {/* Subtle Footer */}
        <div className="text-center xl:text-left text-xs text-[var(--text-muted)]">
          Mutual-connection messaging, 24h stories &amp; peer-to-peer HD video
        </div>
      </div>

      {/* Right Column: Warm Editorial Showcase (Desktop) */}
      <div className="hidden xl:flex xl:w-1/2 items-center justify-center min-h-dvh border-l border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-12">
        <div className="w-full max-w-lg space-y-6">
          <div className="rounded-2xl overflow-hidden border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-sm">
            <div className="relative h-80 overflow-hidden">
              <img
                src={image}
                alt="VidChat conversation preview"
                className="w-full h-full object-cover"
              />
              <div
                className="absolute inset-0"
                style={{
                  background:
                    "linear-gradient(to top, rgba(33,27,25,0.82) 0%, rgba(33,27,25,0.18) 60%, transparent 100%)",
                }}
              />
              <div className="absolute bottom-5 inset-x-6 space-y-2">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#FFFAF6]/90 text-[#352B29] text-[11px] font-medium">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#63836C]" />
                  Real-Time Presence &amp; WebRTC
                </span>
                <h2 className="text-xl font-semibold text-[#F5EAE3] leading-snug">
                  Conversations that feel calm, direct, and intentionally private.
                </h2>
              </div>
            </div>

            <div className="p-5 grid grid-cols-2 gap-3 bg-[var(--bg-surface)]">
              <div className="flex items-start gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-[var(--color-accent-soft)] text-[var(--color-primary)] flex-center shrink-0">
                  <Zap className="w-4 h-4" strokeWidth={1.8} />
                </div>
                <div>
                  <p className="text-xs font-semibold text-[var(--text-primary)]">Instant Sync</p>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    Live stories, receipts &amp; calls
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-[var(--color-success-soft)] text-[var(--color-success)] flex-center shrink-0">
                  <Shield className="w-4 h-4" strokeWidth={1.8} />
                </div>
                <div>
                  <p className="text-xs font-semibold text-[var(--text-primary)]">Mutual Access</p>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    Connect before chatting
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default AuthLayout;
