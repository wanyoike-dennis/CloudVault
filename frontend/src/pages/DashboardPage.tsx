import type { ReactNode } from "react";
import { Cloud, Files, HardDrive, LogOut, ShieldCheck, UserRound } from "lucide-react";
import { useAuth } from "../context/AuthContext";

export default function DashboardPage() {
  const { user, logout } = useAuth();

  return (
    <main className="min-h-screen bg-[#080d19] text-slate-100">
      <header className="border-b border-white/[0.07] bg-[#0b1220]/80">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-5 py-4 sm:px-8">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-blue-600 text-white">
              <Cloud size={22} />
            </span>
            <span className="text-lg font-semibold tracking-tight">CloudVault</span>
          </div>
          <div className="flex items-center gap-4">
            <div className="hidden items-center gap-2 text-sm text-slate-400 sm:flex">
              <span className="flex h-8 w-8 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-indigo-200">
                <UserRound size={15} />
              </span>
              {user?.full_name}
            </div>
            <button
              type="button"
              onClick={logout}
              className="inline-flex items-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-sm text-slate-300 transition hover:border-white/20 hover:bg-white/[0.05] hover:text-white"
            >
              <LogOut size={16} />
              <span className="hidden sm:inline">Sign out</span>
            </button>
          </div>
        </div>
      </header>

      <section className="mx-auto max-w-7xl px-5 py-12 sm:px-8">
        <div className="mb-10">
          <p className="mb-2 text-xs font-semibold uppercase tracking-[0.2em] text-indigo-300">Your workspace</p>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Good to see you, {user?.full_name.split(" ")[0]}.</h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-400">Your CloudVault account is ready. Your personal file space will live here.</p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <OverviewTile icon={<Files size={19} />} label="My files" detail="Your personal file library" />
          <OverviewTile icon={<HardDrive size={19} />} label="Storage" detail="Your storage overview" />
          <OverviewTile icon={<ShieldCheck size={19} />} label="Account security" detail="Your account is active" />
        </div>

        <div className="mt-8 rounded-2xl border border-white/[0.08] bg-gradient-to-br from-[#111b30] to-[#0d1525] p-8 sm:p-10">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-indigo-300/15 bg-indigo-400/10 text-indigo-200">
            <Cloud size={24} />
          </div>
          <h2 className="mt-6 text-xl font-semibold">Your space is ready</h2>
          <p className="mt-2 max-w-lg text-sm leading-6 text-slate-400">
            You are signed in successfully. File uploads, folders and storage management will appear here as we build them.
          </p>
          <div className="mt-6 inline-flex items-center gap-2 rounded-full border border-emerald-400/15 bg-emerald-400/[0.07] px-3 py-1.5 text-xs font-medium text-emerald-300">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            Account active
          </div>
        </div>
      </section>
    </main>
  );
}

function OverviewTile({ icon, label, detail }: { icon: ReactNode; label: string; detail: string }) {
  return (
    <div className="rounded-2xl border border-white/[0.08] bg-[#101827] p-5">
      <div className="mb-5 flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-400/10 text-indigo-300">{icon}</div>
      <p className="text-sm font-medium text-slate-200">{label}</p>
      <p className="mt-1 text-xs text-slate-500">{detail}</p>
    </div>
  );
}
