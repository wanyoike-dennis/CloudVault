import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, Check, Cloud, Eye, EyeOff, LockKeyhole, ShieldCheck } from "lucide-react";
import api from "../services/api";
import { useAuth } from "../context/AuthContext";
import { getApiErrorMessage } from "../services/errors";

export default function RegisterPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    if (password !== confirmPassword) {
      setError("Your passwords do not match.");
      return;
    }

    setIsSubmitting(true);

    try {
      await api.post("/auth/register", {
        full_name: fullName.trim(),
        email: email.trim(),
        password,
      });
      await login({ email: email.trim(), password });
      navigate("/", { replace: true });
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, "We couldn't create your account. Please try again."));
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <main className="relative min-h-screen overflow-hidden bg-[#080d19] text-slate-100">
      <div className="pointer-events-none absolute -right-48 -top-48 h-[520px] w-[520px] rounded-full bg-blue-600/15 blur-[120px]" />
      <div className="pointer-events-none absolute -bottom-64 left-0 h-[560px] w-[560px] rounded-full bg-indigo-500/10 blur-[140px]" />

      <div className="relative mx-auto grid min-h-screen max-w-[1440px] lg:grid-cols-[0.95fr_1.05fr]">
        <section className="flex items-center justify-center px-5 py-12 sm:px-8 lg:order-2">
          <div className="w-full max-w-[440px]">
            <Brand />
            <div className="mb-8 mt-10">
              <p className="mb-3 text-xs font-semibold uppercase tracking-[0.22em] text-indigo-300">Get started</p>
              <h1 className="text-3xl font-semibold tracking-tight">Create your account</h1>
              <p className="mt-2 text-sm leading-6 text-slate-400">Set up your private space for everything you want to keep.</p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {error && (
                <div role="alert" className="rounded-xl border border-rose-400/20 bg-rose-400/[0.08] px-4 py-3 text-sm text-rose-200">
                  {error}
                </div>
              )}

              <label className="block">
                <span className="mb-2 block text-sm font-medium text-slate-300">Full name</span>
                <input
                  type="text"
                  autoComplete="name"
                  minLength={2}
                  maxLength={120}
                  required
                  value={fullName}
                  onChange={(event) => setFullName(event.target.value)}
                  placeholder="Your name"
                  className="h-12 w-full rounded-xl border border-white/10 bg-white/[0.035] px-4 text-sm text-white outline-none transition placeholder:text-slate-600 focus:border-indigo-400/60 focus:ring-4 focus:ring-indigo-500/10"
                />
              </label>

              <label className="block">
                <span className="mb-2 block text-sm font-medium text-slate-300">Email address</span>
                <input
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="you@example.com"
                  className="h-12 w-full rounded-xl border border-white/10 bg-white/[0.035] px-4 text-sm text-white outline-none transition placeholder:text-slate-600 focus:border-indigo-400/60 focus:ring-4 focus:ring-indigo-500/10"
                />
              </label>

              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-2 block text-sm font-medium text-slate-300">Password</span>
                  <div className="relative">
                    <input
                      type={showPassword ? "text" : "password"}
                      autoComplete="new-password"
                      minLength={8}
                      maxLength={128}
                      required
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      placeholder="At least 8 characters"
                      className="h-12 w-full rounded-xl border border-white/10 bg-white/[0.035] px-4 pr-11 text-sm text-white outline-none transition placeholder:text-slate-600 focus:border-indigo-400/60 focus:ring-4 focus:ring-indigo-500/10"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((visible) => !visible)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-slate-500 hover:text-slate-200"
                    >
                      {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                    </button>
                  </div>
                </label>

                <label className="block">
                  <span className="mb-2 block text-sm font-medium text-slate-300">Confirm password</span>
                  <input
                    type={showPassword ? "text" : "password"}
                    autoComplete="new-password"
                    minLength={8}
                    maxLength={128}
                    required
                    value={confirmPassword}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                    placeholder="Repeat password"
                    className="h-12 w-full rounded-xl border border-white/10 bg-white/[0.035] px-4 text-sm text-white outline-none transition placeholder:text-slate-600 focus:border-indigo-400/60 focus:ring-4 focus:ring-indigo-500/10"
                  />
                </label>
              </div>

              <div className="flex items-start gap-2 pt-1 text-xs leading-5 text-slate-500">
                <Check size={15} className="mt-0.5 shrink-0 text-emerald-400" />
                Use at least 8 characters. You can access your files after signing in.
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="group flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-indigo-500 px-4 text-sm font-semibold text-white shadow-lg shadow-indigo-950/40 transition hover:bg-indigo-400 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isSubmitting ? "Creating account..." : "Create account"}
                {!isSubmitting && <ArrowRight size={17} className="transition-transform group-hover:translate-x-1" />}
              </button>
            </form>

            <p className="mt-7 text-center text-sm text-slate-400">
              Already have an account?{" "}
              <Link to="/login" className="font-semibold text-indigo-300 transition hover:text-indigo-200">Sign in</Link>
            </p>
            <div className="mt-9 flex items-center justify-center gap-2 text-xs text-slate-600">
              <LockKeyhole size={13} />
              Your account is protected with secure authentication
            </div>
          </div>
        </section>

        <section className="relative hidden flex-col justify-between border-r border-white/[0.06] px-14 py-12 lg:order-1 lg:flex xl:px-20">
          <Brand />
          <div className="max-w-lg pb-10">
            <div className="mb-7 inline-flex items-center gap-2 rounded-full border border-blue-400/20 bg-blue-400/[0.08] px-3 py-1.5 text-xs font-medium text-blue-200">
              <ShieldCheck size={14} />
              A secure home for your files
            </div>
            <h2 className="text-5xl font-semibold leading-[1.12] tracking-tight xl:text-6xl">
              Make room for
              <span className="block bg-gradient-to-r from-blue-300 via-indigo-300 to-cyan-200 bg-clip-text text-transparent">what matters.</span>
            </h2>
            <p className="mt-6 max-w-md text-base leading-7 text-slate-400">
              Bring your documents, photos and important files together in one thoughtfully organized space.
            </p>
            <div className="mt-10 space-y-4">
              <Benefit title="One private space" detail="Keep personal files together and organized." />
              <Benefit title="Simple access" detail="Sign in securely whenever you need your files." />
              <Benefit title="Built around you" detail="Your account and your storage, under your control." />
            </div>
          </div>
          <p className="text-xs text-slate-600">© {new Date().getFullYear()} CloudVault</p>
        </section>
      </div>
    </main>
  );
}

function Brand() {
  return (
    <Link to="/login" className="inline-flex w-fit items-center gap-3">
      <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-blue-600 text-white shadow-lg shadow-indigo-950/50">
        <Cloud size={22} />
      </span>
      <span className="text-lg font-semibold tracking-tight text-white">CloudVault</span>
    </Link>
  );
}

function Benefit({ title, detail }: { title: string; detail: string }) {
  return (
    <div className="flex items-start gap-3">
      <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-400/10 text-emerald-300"><Check size={15} /></span>
      <div>
        <p className="text-sm font-medium text-slate-200">{title}</p>
        <p className="mt-1 text-xs text-slate-500">{detail}</p>
      </div>
    </div>
  );
}
