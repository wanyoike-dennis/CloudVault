import { useState, type FormEvent, type ReactNode } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { ArrowRight, Cloud, Eye, EyeOff, LockKeyhole, ShieldCheck } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { getApiErrorMessage } from "../services/errors";

interface LocationState {
  from?: {
    pathname?: string;
  };
}

export default function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const destination = (location.state as LocationState | null)?.from?.pathname ?? "/";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setIsSubmitting(true);

    try {
      await login({ email: email.trim(), password });
      navigate(destination, { replace: true });
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, "We couldn't sign you in. Please check your details."));
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <main className="relative min-h-screen overflow-hidden bg-[#080d19] text-slate-100">
      <div className="pointer-events-none absolute -left-48 -top-48 h-[520px] w-[520px] rounded-full bg-indigo-600/15 blur-[120px]" />
      <div className="pointer-events-none absolute -bottom-64 right-0 h-[560px] w-[560px] rounded-full bg-blue-500/10 blur-[140px]" />

      <div className="relative mx-auto grid min-h-screen max-w-[1440px] lg:grid-cols-[1.05fr_0.95fr]">
        <section className="hidden flex-col justify-between border-r border-white/[0.06] px-14 py-12 lg:flex xl:px-20">
          <Brand />
          <div className="max-w-xl pb-10">
            <div className="mb-7 inline-flex items-center gap-2 rounded-full border border-indigo-400/20 bg-indigo-400/[0.08] px-3 py-1.5 text-xs font-medium text-indigo-200">
              <ShieldCheck size={14} />
              Private by design
            </div>
            <h1 className="text-5xl font-semibold leading-[1.12] tracking-tight xl:text-6xl">
              Your digital world,
              <span className="block bg-gradient-to-r from-indigo-300 via-blue-300 to-cyan-200 bg-clip-text text-transparent">
                all in one place.
              </span>
            </h1>
            <p className="mt-6 max-w-md text-base leading-7 text-slate-400">
              A calmer, more secure home for the files that matter. Keep everything organized and within reach.
            </p>
            <div className="mt-12 grid grid-cols-2 gap-3">
              <Feature icon={<LockKeyhole size={17} />} title="Private storage" detail="Your files stay yours" />
              <Feature icon={<Cloud size={17} />} title="Access anywhere" detail="Your space, on demand" />
            </div>
          </div>
          <p className="text-xs text-slate-600">© {new Date().getFullYear()} CloudVault. Your space, securely stored.</p>
        </section>

        <section className="flex items-center justify-center px-5 py-12 sm:px-8">
          <div className="w-full max-w-[420px]">
            <div className="mb-12 lg:hidden"><Brand /></div>
            <div className="mb-9">
              <p className="mb-3 text-xs font-semibold uppercase tracking-[0.22em] text-indigo-300">Welcome back</p>
              <h2 className="text-3xl font-semibold tracking-tight">Sign in to CloudVault</h2>
              <p className="mt-2 text-sm leading-6 text-slate-400">Enter your details to access your personal cloud.</p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-5">
              {error && (
                <div role="alert" className="rounded-xl border border-rose-400/20 bg-rose-400/[0.08] px-4 py-3 text-sm text-rose-200">
                  {error}
                </div>
              )}

              <label className="block">
                <span className="mb-2 block text-sm font-medium text-slate-300">Email address</span>
                <input
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="you@example.com"
                  className="h-12 w-full rounded-xl border border-white/10 bg-white/[0.035] px-4 text-sm text-white outline-none transition placeholder:text-slate-600 focus:border-indigo-400/60 focus:bg-white/[0.055] focus:ring-4 focus:ring-indigo-500/10"
                />
              </label>

              <label className="block">
                <span className="mb-2 block text-sm font-medium text-slate-300">Password</span>
                <div className="relative">
                  <input
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder="Enter your password"
                    className="h-12 w-full rounded-xl border border-white/10 bg-white/[0.035] px-4 pr-12 text-sm text-white outline-none transition placeholder:text-slate-600 focus:border-indigo-400/60 focus:bg-white/[0.055] focus:ring-4 focus:ring-indigo-500/10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((visible) => !visible)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="absolute inset-y-0 right-0 flex w-12 items-center justify-center text-slate-500 transition hover:text-slate-200"
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </label>

              <button
                type="submit"
                disabled={isSubmitting}
                className="group flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-indigo-500 px-4 text-sm font-semibold text-white shadow-lg shadow-indigo-950/40 transition hover:bg-indigo-400 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isSubmitting ? "Signing in..." : "Sign in"}
                {!isSubmitting && <ArrowRight size={17} className="transition-transform group-hover:translate-x-1" />}
              </button>
            </form>

            <p className="mt-8 text-center text-sm text-slate-400">
              New to CloudVault?{" "}
              <Link to="/register" className="font-semibold text-indigo-300 transition hover:text-indigo-200">Create an account</Link>
            </p>
            <div className="mt-12 flex items-center justify-center gap-2 text-xs text-slate-600">
              <LockKeyhole size={13} />
              Your connection is protected
            </div>
          </div>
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

function Feature({ icon, title, detail }: { icon: ReactNode; title: string; detail: string }) {
  return (
    <div className="rounded-2xl border border-white/[0.07] bg-white/[0.025] p-4">
      <div className="mb-3 flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-400/10 text-indigo-300">{icon}</div>
      <p className="text-sm font-medium text-slate-200">{title}</p>
      <p className="mt-1 text-xs text-slate-500">{detail}</p>
    </div>
  );
}
