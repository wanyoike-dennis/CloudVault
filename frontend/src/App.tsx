
import { useEffect, useState } from "react";
import { Cloud, ShieldCheck, HardDrive, FolderOpen } from "lucide-react";
import api from "./services/api";

function App() {
  const [apiStatus, setApiStatus] = useState("Checking...");
  const [dbStatus, setDbStatus] = useState("Checking...");

  useEffect(() => {
    api.get("/health")
      .then(() => setApiStatus("Connected"))
      .catch(() => setApiStatus("Disconnected"));

    api.get("/health/database")
      .then((response) => {
        setDbStatus(response.data.status === "healthy"
          ? "Connected"
          : "Disconnected");
      })
      .catch(() => setDbStatus("Disconnected"));
  }, []);

  return (
    <main className="min-h-screen bg-[#0b1120] text-slate-100">
      <header className="flex items-center justify-between border-b border-white/10 px-8 py-5">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-blue-600 p-2">
            <Cloud size={24} />
          </div>
          <span className="text-xl font-bold">CloudVault</span>
        </div>

        <div className="text-sm text-slate-400">
          Personal Cloud Storage
        </div>
      </header>

      <section className="mx-auto max-w-6xl px-8 py-16">
        <div className="mb-12">
          <p className="mb-3 text-sm font-semibold uppercase tracking-widest text-blue-400">
            Your files. Your space.
          </p>

          <h1 className="mb-4 text-4xl font-bold md:text-5xl">
            Welcome to CloudVault
          </h1>

          <p className="max-w-2xl text-lg text-slate-400">
            A secure place to store, organize and access your
            digital files from anywhere.
          </p>
        </div>

        <div className="grid gap-5 md:grid-cols-3">
          {[
            {
              title: "File Management",
              description: "Organize your files and folders.",
              icon: FolderOpen,
            },
            {
              title: "Secure Storage",
              description: "Keep your files protected.",
              icon: ShieldCheck,
            },
            {
              title: "Cloud Access",
              description: "Access your files whenever you need them.",
              icon: HardDrive,
            },
          ].map((item) => {
            const Icon = item.icon;

            return (
              <div
                key={item.title}
                className="rounded-2xl border border-white/10 bg-[#151d2e] p-6"
              >
                <Icon className="mb-5 text-blue-400" size={28} />
                <h2 className="mb-2 text-lg font-semibold">
                  {item.title}
                </h2>
                <p className="text-sm text-slate-400">
                  {item.description}
                </p>
              </div>
            );
          })}
        </div>

        <div className="mt-10 rounded-2xl border border-white/10 bg-[#151d2e] p-6">
          <h2 className="mb-5 text-lg font-semibold">
            System Status
          </h2>

          <div className="grid gap-5 sm:grid-cols-2">
            <div className="flex items-center justify-between">
              <span className="text-slate-400">FastAPI Backend</span>
              <span className={apiStatus === "Connected" ? "text-emerald-400" : "text-amber-400"}>
                {apiStatus}
              </span>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-slate-400">PostgreSQL Database</span>
              <span className={dbStatus === "Connected" ? "text-emerald-400" : "text-amber-400"}>
                {dbStatus}
              </span>
            </div>
          </div>
        </div>
      </section>

      <footer className="border-t border-white/10 px-8 py-6 text-center text-sm text-slate-500">
        CloudVault · Your personal cloud storage platform
      </footer>
    </main>
  );
}

export default App;
