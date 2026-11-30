import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Clock,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { apiClient, formatDuration } from "../../../utils/api";

const OTP_LENGTH = 6;

const OtpVerificationStep = ({
  initialChallenge,
  onVerified,
  onCancel,
}) => {
  const [challengeToken, setChallengeToken] = useState(initialChallenge?.challengeToken || "");
  const [maskedEmail, setMaskedEmail] = useState(initialChallenge?.maskedEmail || "");
  const [digits, setDigits] = useState(Array(OTP_LENGTH).fill(""));
  const [verifying, setVerifying] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState("");
  const [infoNotice, setInfoNotice] = useState("");

  const [cooldownSeconds, setCooldownSeconds] = useState(
    Number(initialChallenge?.cooldownSeconds) || 60
  );
  const [expiresAtMs, setExpiresAtMs] = useState(() =>
    initialChallenge?.expiresAt
      ? new Date(initialChallenge.expiresAt).getTime()
      : Date.now() + 5 * 60 * 1000
  );
  const [secondsLeft, setSecondsLeft] = useState(() =>
    Math.max(0, Math.ceil((expiresAtMs - Date.now()) / 1000))
  );

  const inputRefs = useRef([]);

  useEffect(() => {
    inputRefs.current[0]?.focus();
  }, []);

  // Live expiry countdown + 60s resend cooldown ticker
  useEffect(() => {
    const timer = setInterval(() => {
      const remainingExp = Math.max(0, Math.ceil((expiresAtMs - Date.now()) / 1000));
      setSecondsLeft(remainingExp);
      setCooldownSeconds((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [expiresAtMs]);

  const codeValue = digits.join("");
  const isExpired = secondsLeft <= 0;

  const submitCode = async (overrideCode = null) => {
    const finalOtp = overrideCode || codeValue;
    if (verifying || resending) return;
    if (!/^\d{6}$/.test(finalOtp)) {
      setError("Please enter all 6 digits of your verification code.");
      return;
    }
    if (isExpired) {
      setError("This verification code has expired. Please request a new code.");
      return;
    }

    setVerifying(true);
    setError("");
    setInfoNotice("");
    try {
      const res = await apiClient.post("/api/v1/users/login/verify-otp", {
        challengeToken,
        otp: finalOtp,
      });
      const authData = res?.data?.data;
      if (!authData?.token || !authData?.user) {
        setError("Verification succeeded, but session data was missing. Please retry.");
        return;
      }
      onVerified?.(authData);
    } catch (err) {
      const msg =
        err?.response?.data?.message ||
        "Verification failed. Please check the code and try again.";
      setError(msg);
      if (err?.response?.status === 429 && msg.toLowerCase().includes("maximum")) {
        setDigits(Array(OTP_LENGTH).fill(""));
      }
    } finally {
      setVerifying(false);
    }
  };

  const handleDigitChange = (index, rawVal) => {
    setError("");
    const cleaned = String(rawVal || "").replace(/\D/g, "");
    if (!cleaned) {
      setDigits((prev) => {
        const next = [...prev];
        next[index] = "";
        return next;
      });
      return;
    }

    // Support autofill / multi-char insertion in one input
    if (cleaned.length > 1) {
      const next = [...digits];
      for (let i = 0; i < OTP_LENGTH - index && i < cleaned.length; i++) {
        next[index + i] = cleaned[i];
      }
      setDigits(next);
      const focusIdx = Math.min(OTP_LENGTH - 1, index + cleaned.length);
      inputRefs.current[focusIdx]?.focus();
      return;
    }

    setDigits((prev) => {
      const next = [...prev];
      next[index] = cleaned;
      return next;
    });
    if (index < OTP_LENGTH - 1) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handleKeyDown = (index, e) => {
    if (e.key === "Backspace") {
      if (digits[index]) {
        e.preventDefault();
        setDigits((prev) => {
          const next = [...prev];
          next[index] = "";
          return next;
        });
      } else if (index > 0) {
        e.preventDefault();
        setDigits((prev) => {
          const next = [...prev];
          next[index - 1] = "";
          return next;
        });
        inputRefs.current[index - 1]?.focus();
      }
    } else if (e.key === "ArrowLeft" && index > 0) {
      e.preventDefault();
      inputRefs.current[index - 1]?.focus();
    } else if (e.key === "ArrowRight" && index < OTP_LENGTH - 1) {
      e.preventDefault();
      inputRefs.current[index + 1]?.focus();
    } else if (e.key === "Enter" && codeValue.length === OTP_LENGTH) {
      e.preventDefault();
      submitCode();
    }
  };

  const handlePaste = (e) => {
    e.preventDefault();
    const pasted = (e.clipboardData?.getData("text") || "").replace(/\D/g, "").slice(0, OTP_LENGTH);
    if (!pasted) return;
    const next = Array(OTP_LENGTH).fill("");
    for (let i = 0; i < pasted.length; i++) {
      next[i] = pasted[i];
    }
    setError("");
    setDigits(next);
    const nextFocus = Math.min(OTP_LENGTH - 1, pasted.length);
    inputRefs.current[nextFocus]?.focus();
  };

  const handleResend = async () => {
    if (cooldownSeconds > 0 || resending || verifying) return;
    setResending(true);
    setError("");
    setInfoNotice("");
    try {
      const res = await apiClient.post("/api/v1/users/login/resend-otp", {
        challengeToken,
      });
      const data = res?.data?.data || {};
      if (data.challengeToken) setChallengeToken(data.challengeToken);
      if (data.maskedEmail) setMaskedEmail(data.maskedEmail);
      const nextExp = data.expiresAt
        ? new Date(data.expiresAt).getTime()
        : Date.now() + 5 * 60 * 1000;
      setExpiresAtMs(nextExp);
      setSecondsLeft(Math.max(0, Math.ceil((nextExp - Date.now()) / 1000)));
      setCooldownSeconds(Number(data.cooldownSeconds) || 60);
      setDigits(Array(OTP_LENGTH).fill(""));
      setInfoNotice("A new 6-digit verification code has been sent to your email.");
      inputRefs.current[0]?.focus();
    } catch (err) {
      const retryHeader = Number(err?.response?.headers?.["retry-after"]);
      if (retryHeader > 0) setCooldownSeconds(retryHeader);
      setError(err?.response?.data?.message || "Could not resend verification code.");
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="surface-card rounded-2xl p-6 sm:p-8 w-full animate-fade-in-scale">
      <div className="mb-5 space-y-2">
        <div className="w-10 h-10 rounded-xl bg-[var(--color-accent-soft)] text-[var(--color-primary)] flex-center">
          <ShieldCheck className="w-5 h-5" strokeWidth={1.9} />
        </div>
        <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
          Verify your sign-in
        </h1>
        <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
          Enter the 6-digit verification code sent to{" "}
          <span className="font-semibold text-[var(--text-primary)]">{maskedEmail || "your email"}</span>.
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="mb-4 flex items-start gap-2.5 px-3.5 py-2.5 rounded-xl bg-[var(--color-danger-soft)] border border-[var(--color-danger)]/30 text-[var(--color-danger)] text-xs sm:text-sm font-medium"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={2} />
          <span>{error}</span>
        </div>
      )}

      {infoNotice && (
        <div className="mb-4 px-3.5 py-2.5 rounded-xl bg-[var(--color-success-soft)] border border-[var(--color-success)]/30 text-[var(--color-success)] text-xs font-medium">
          {infoNotice}
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          submitCode();
        }}
        className="space-y-5"
      >
        <div
          className="grid grid-cols-6 gap-2 sm:gap-2.5"
          onPaste={handlePaste}
        >
          {digits.map((digit, idx) => (
            <input
              key={idx}
              ref={(el) => {
                inputRefs.current[idx] = el;
              }}
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              autoComplete={idx === 0 ? "one-time-code" : "off"}
              maxLength={1}
              value={digit}
              onChange={(e) => handleDigitChange(idx, e.target.value)}
              onKeyDown={(e) => handleKeyDown(idx, e)}
              aria-label={`Verification digit ${idx + 1}`}
              disabled={verifying}
              className="h-12 sm:h-13 w-full text-center text-lg sm:text-xl font-semibold tabular-nums input-field rounded-xl"
            />
          ))}
        </div>

        <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
          <span className={`inline-flex items-center gap-1.5 ${isExpired ? "text-[var(--color-danger)] font-medium" : ""}`}>
            <Clock className="w-3.5 h-3.5" strokeWidth={1.8} />
            {isExpired ? "Code expired" : `Expires in ${formatDuration(secondsLeft)}`}
          </span>

          <button
            type="button"
            disabled={cooldownSeconds > 0 || resending || verifying}
            onClick={handleResend}
            className="inline-flex items-center gap-1.5 font-medium text-[var(--color-primary)] hover:underline disabled:opacity-50 disabled:no-underline cursor-pointer disabled:cursor-not-allowed"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${resending ? "animate-spin" : ""}`} />
            <span>
              {resending
                ? "Sending..."
                : cooldownSeconds > 0
                ? `Resend in ${cooldownSeconds}s`
                : "Resend OTP"}
            </span>
          </button>
        </div>

        <button
          type="submit"
          disabled={verifying || codeValue.length !== OTP_LENGTH || isExpired}
          className="w-full px-4 py-2.5 flex-center gap-2 rounded-xl font-medium text-sm btn-primary disabled:opacity-60 cursor-pointer disabled:cursor-not-allowed"
        >
          {verifying ? (
            <>
              <span className="w-4 h-4 rounded-full border-2 border-current/30 border-t-current animate-spin" />
              <span>Verifying code...</span>
            </>
          ) : (
            <>
              <span>Verify &amp; Sign In</span>
              <ArrowRight className="w-4 h-4" strokeWidth={2} />
            </>
          )}
        </button>

        <button
          type="button"
          disabled={verifying || resending}
          onClick={onCancel}
          className="w-full px-4 py-2 flex-center gap-1.5 rounded-xl text-xs font-medium btn-secondary cursor-pointer disabled:opacity-50"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Sign In</span>
        </button>
      </form>
    </div>
  );
};

export default OtpVerificationStep;
