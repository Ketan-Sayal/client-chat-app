import { ArrowRight, Mail, Lock, AlertCircle, Eye, EyeOff } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useForm } from "react-hook-form";
import { useAuthContext } from "../../../context/AuthContext";
import Cookies from "js-cookie";
import { apiClient } from "../../../utils/api";
import OtpVerificationStep from "./OtpVerificationStep";

const SignInForm = () => {
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [otpChallenge, setOtpChallenge] = useState(null);
  const { setUser } = useAuthContext();
  const navigate = useNavigate();
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm();

  const completeAuthenticatedSignIn = (authData) => {
    if (!authData?.token || !authData?.user) {
      setError("Authentication session could not be established.");
      return;
    }
    Cookies.set("chat-app-token", authData.token, { expires: 2 });
    setUser(authData.user);
    navigate("/");
  };

  const signIn = async (data) => {
    setLoading(true);
    setError("");
    try {
      const signInData = (
        await apiClient.post(
          "/api/v1/users/login",
          { ...data },
          { headers: { "content-type": "multipart/form-data" } }
        )
      ).data?.data;

      if (signInData?.otpRequired && signInData?.challengeToken) {
        Cookies.remove("chat-app-token");
        setOtpChallenge({
          challengeToken: signInData.challengeToken,
          maskedEmail: signInData.maskedEmail,
          expiresAt: signInData.expiresAt,
          cooldownSeconds: signInData.cooldownSeconds,
        });
        return;
      }

      if (signInData?.token && signInData?.user) {
        completeAuthenticatedSignIn(signInData);
      } else {
        setError("Verification challenge could not be started.");
      }
    } catch (err) {
      setError(err?.response?.data?.message || "Failed to sign in");
    } finally {
      setLoading(false);
    }
  };

  if (otpChallenge) {
    return (
      <OtpVerificationStep
        initialChallenge={otpChallenge}
        onVerified={completeAuthenticatedSignIn}
        onCancel={() => {
          setOtpChallenge(null);
          setError("");
        }}
      />
    );
  }

  return (
    <div className="surface-card rounded-2xl p-6 sm:p-8 w-full">
      <div className="mb-6 space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
          Welcome back
        </h1>
        <p className="text-sm text-[var(--text-secondary)]">
          Sign in to continue your conversations and video calls.
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="mb-5 flex items-start gap-2.5 px-3.5 py-2.5 rounded-xl bg-[var(--color-danger-soft)] border border-[var(--color-danger)]/30 text-[var(--color-danger)] text-sm font-medium"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={2} />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit(signIn)} className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="email"
            className="text-xs font-medium text-[var(--text-secondary)]"
          >
            Email address
          </label>
          <div className="relative">
            <Mail
              className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none"
              strokeWidth={1.8}
            />
            <input
              {...register("email", {
                required: { value: true, message: "Email is required" },
              })}
              type="email"
              id="email"
              placeholder="name@example.com"
              className="w-full input-field text-sm rounded-xl pl-10 pr-4 py-2.5"
            />
          </div>
          {errors?.email && (
            <p className="text-[var(--color-danger)] text-xs font-medium">
              {errors.email.message}
            </p>
          )}
        </div>

        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="password"
            className="text-xs font-medium text-[var(--text-secondary)]"
          >
            Password
          </label>
          <div className="w-full relative">
            <Lock
              className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none"
              strokeWidth={1.8}
            />
            <input
              {...register("password", {
                required: { value: true, message: "Password is required" },
              })}
              id="password"
              type={showPassword ? "text" : "password"}
              placeholder="Enter your password"
              className="w-full input-field text-sm rounded-xl pl-10 pr-11 py-2.5"
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              title={showPassword ? "Hide password" : "Show password"}
              aria-label={showPassword ? "Hide password" : "Show password"}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
            >
              {showPassword ? (
                <Eye className="w-4 h-4" strokeWidth={1.8} />
              ) : (
                <EyeOff className="w-4 h-4" strokeWidth={1.8} />
              )}
            </button>
          </div>
          {errors?.password && (
            <p className="text-[var(--color-danger)] text-xs font-medium">
              {errors.password.message}
            </p>
          )}
        </div>

        <div className="w-full flex flex-col gap-4 pt-2">
          <button
            disabled={loading}
            type="submit"
            className="w-full px-4 py-2.5 flex-center gap-2 rounded-xl font-medium text-sm btn-primary disabled:opacity-65 cursor-pointer disabled:cursor-not-allowed"
          >
            {loading ? (
              <>
                <span className="w-4 h-4 rounded-full border-2 border-current/30 border-t-current animate-spin" />
                <span>Sending code...</span>
              </>
            ) : (
              <>
                <span>Continue</span>
                <ArrowRight className="w-4 h-4" strokeWidth={2} />
              </>
            )}
          </button>

          <p className="text-center text-sm text-[var(--text-secondary)]">
            Don't have an account?{" "}
            <Link
              to="/signup"
              className="text-[var(--color-primary)] font-medium hover:underline underline-offset-4"
            >
              Create account
            </Link>
          </p>
        </div>
      </form>
    </div>
  );
};

export default SignInForm;
