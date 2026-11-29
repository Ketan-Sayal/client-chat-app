import { ArrowRight, Mail, Lock, User, AlertCircle, Eye, EyeOff, Camera, UploadCloud } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useForm } from "react-hook-form";
import { useAuthContext } from "../../../context/AuthContext";
import Cookies from "js-cookie";
import { apiClient } from "../../../utils/api";

const SignupForm = () => {
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [imagePreview, setImagePreview] = useState(null);
  const [imageFile, setImageFile] = useState(null);
  const [error, setError] = useState("");
  const { setUser } = useAuthContext();
  const navigate = useNavigate();
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm();

  const signup = async (data) => {
    setLoading(true);
    setError("");
    try {
      let signupData = null;
      if (!imageFile) {
        signupData = (await apiClient.post("/api/v1/users/create", { ...data })).data?.data;
      } else {
        signupData = (
          await apiClient.post(
            "/api/v1/users/create",
            { ...data, pic: imageFile },
            { headers: { "content-type": "multipart/form-data" } }
          )
        ).data?.data;
      }
      Cookies.set("chat-app-token", signupData?.token, { expires: 2 });
      setUser(signupData?.user);
      navigate("/");
    } catch (err) {
      setError(err?.response?.data?.message || "Failed to create account");
    } finally {
      setLoading(false);
    }
  };

  const handleImagePreview = (e) => {
    if (e.target.files && e.target.files[0]) {
      setImageFile(e.target.files[0]);
      setImagePreview(URL.createObjectURL(e.target.files[0]));
    }
  };

  return (
    <div className="surface-card rounded-2xl p-6 sm:p-7 w-full">
      <div className="mb-5 space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
          Create account
        </h1>
        <p className="text-sm text-[var(--text-secondary)]">
          Set up your profile to connect, chat, and call live.
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="mb-4 flex items-start gap-2.5 px-3.5 py-2.5 rounded-xl bg-[var(--color-danger-soft)] border border-[var(--color-danger)]/30 text-[var(--color-danger)] text-sm font-medium"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={2} />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit(signup)} className="flex flex-col gap-3.5">
        {/* Profile Avatar Picker */}
        <div className="flex flex-col items-center gap-1.5">
          <input
            type="file"
            id="pic"
            name="pic"
            accept="image/*"
            className="hidden"
            onChange={handleImagePreview}
          />
          <button
            type="button"
            onClick={() => document.getElementById("pic").click()}
            title="Upload profile picture"
            aria-label="Upload profile picture"
            className="group relative w-20 h-20 rounded-full border border-[var(--border-strong)] bg-[var(--bg-secondary)] hover:border-[var(--color-primary)] transition-colors cursor-pointer overflow-hidden flex-center"
          >
            {imagePreview ? (
              <>
                <img src={imagePreview} alt="Profile preview" className="w-full h-full object-cover" />
                <div className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 transition-opacity flex-center">
                  <Camera className="text-white w-5 h-5" strokeWidth={1.8} />
                </div>
              </>
            ) : (
              <div className="flex-center flex-col gap-1 text-[var(--text-secondary)] group-hover:text-[var(--color-primary)] transition-colors">
                <UploadCloud className="w-5 h-5" strokeWidth={1.8} />
                <span className="text-[10px] font-medium uppercase tracking-wider">Photo</span>
              </div>
            )}
          </button>
          <span className="text-xs text-[var(--text-muted)]">
            {imagePreview ? "Tap avatar to change photo" : "Optional profile photo"}
          </span>
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="name" className="text-xs font-medium text-[var(--text-secondary)]">
            Full Name <span className="text-[var(--text-muted)]">(optional)</span>
          </label>
          <div className="relative">
            <User
              className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none"
              strokeWidth={1.8}
            />
            <input
              {...register("name")}
              id="name"
              type="text"
              placeholder="Clara Vance"
              className="w-full input-field text-sm rounded-xl pl-10 pr-4 py-2.5"
            />
          </div>
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="username" className="text-xs font-medium text-[var(--text-secondary)]">
            Username
          </label>
          <div className="relative">
            <User
              className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none"
              strokeWidth={1.8}
            />
            <input
              {...register("username", {
                required: { value: true, message: "Username is required" },
              })}
              id="username"
              type="text"
              placeholder="claravance"
              className="w-full input-field text-sm rounded-xl pl-10 pr-4 py-2.5"
            />
          </div>
          {errors?.username && (
            <p className="text-[var(--color-danger)] text-xs font-medium">
              {errors.username.message}
            </p>
          )}
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="email" className="text-xs font-medium text-[var(--text-secondary)]">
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

        <div className="flex flex-col gap-1">
          <label htmlFor="password" className="text-xs font-medium text-[var(--text-secondary)]">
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
              placeholder="Create a password"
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
                <span>Creating account...</span>
              </>
            ) : (
              <>
                <span>Create Account</span>
                <ArrowRight className="w-4 h-4" strokeWidth={2} />
              </>
            )}
          </button>

          <p className="text-center text-sm text-[var(--text-secondary)]">
            Already have an account?{" "}
            <Link
              to="/login"
              className="text-[var(--color-primary)] font-medium hover:underline underline-offset-4"
            >
              Sign in
            </Link>
          </p>
        </div>
      </form>
    </div>
  );
};

export default SignupForm;
