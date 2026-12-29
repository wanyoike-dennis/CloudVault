import { useCallback, useEffect, useRef, useState, type FormEvent, type ChangeEvent } from "react";
import axios from "axios";
import {
  ArrowDownToLine,
  ChevronRight,
  Cloud,
  File,
  Folder,
  FolderPlus,
  HardDrive,
  History,
  LoaderCircle,
  LogOut,
  RotateCcw,
  Share2,
  Trash2,
  Upload,
  UserRound,
} from "lucide-react";
import { useAuth } from "../context/useAuth";
import ShareDialog from "../components/ShareDialog";
import FileVersionsDialog from "../components/FileVersionsDialog";
import {
  createFolder,
  downloadFile,
  getStorageUsage,
  listFiles,
  listFolders,
  listRecycleBin,
  moveFileToRecycleBin,
  permanentlyDeleteFile,
  restoreFile,
  uploadFile,
  type Folder as CloudFolder,
  type StoredFile,
  type StorageUsage,
} from "../services/files";

type WorkspaceView = "files" | "recycle";
type Breadcrumb = { id: string | null; name: string };

function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / 1024 ** index).toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function getErrorMessage(error: unknown): string {
  if (axios.isAxiosError<{ detail?: string }>(error)) {
    return error.response?.data?.detail ?? error.message;
  }
  return error instanceof Error ? error.message : "Something went wrong. Please try again.";
}

export default function DashboardPage() {
  const { user, logout } = useAuth();
  const [view, setView] = useState<WorkspaceView>("files");
  const [breadcrumbs, setBreadcrumbs] = useState<Breadcrumb[]>([
    { id: null, name: "My files" },
  ]);
  const currentFolderId = breadcrumbs[breadcrumbs.length - 1]?.id ?? null;
  const [folders, setFolders] = useState<CloudFolder[]>([]);
  const [files, setFiles] = useState<StoredFile[]>([]);
  const [usage, setUsage] = useState<StorageUsage>({ used_bytes: 0, file_count: 0 });
  const [isLoading, setIsLoading] = useState(true);
  const [isCreatingFolder, setIsCreatingFolder] = useState(false);
  const [folderName, setFolderName] = useState("");
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const uploadInputRef = useRef<HTMLInputElement>(null);
  const [sharingFile, setSharingFile] = useState<StoredFile | null>(null);
  const [versioningFile, setVersioningFile] = useState<StoredFile | null>(null);

  const loadWorkspace = useCallback(async () => {
    try {
      const nextUsage = await getStorageUsage();
      setUsage(nextUsage);

      if (view === "recycle") {
        const recycledFiles = await listRecycleBin();
        setFiles(recycledFiles);
        setFolders([]);
      } else {
        const [nextFolders, nextFiles] = await Promise.all([
          listFolders(currentFolderId),
          listFiles(currentFolderId),
        ]);
        setFolders(nextFolders);
        setFiles(nextFiles);
      }
      setError("");
    } catch (loadError) {
      setError(getErrorMessage(loadError));
    } finally {
      setIsLoading(false);
    }
  }, [currentFolderId, view]);

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) return loadWorkspace();
      return undefined;
    });
    return () => {
      cancelled = true;
    };
  }, [loadWorkspace]);

  const handleCreateFolder = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = folderName.trim();
    if (!name) return;

    setIsBusy(true);
    setError("");
    try {
      await createFolder(name, currentFolderId);
      setFolderName("");
      setIsCreatingFolder(false);
      setNotice(`Folder “${name}” created.`);
      await loadWorkspace();
    } catch (actionError) {
      setError(getErrorMessage(actionError));
    } finally {
      setIsBusy(false);
    }
  };

  const handleUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const selectedFiles = Array.from(event.target.files ?? []);
    if (selectedFiles.length === 0) return;

    setIsBusy(true);
    setError("");
    setNotice("");
    try {
      for (const selectedFile of selectedFiles) {
        await uploadFile(selectedFile, currentFolderId);
      }
      setNotice(selectedFiles.length === 1
        ? "File uploaded successfully."
        : `${selectedFiles.length} files uploaded successfully.`);
      await loadWorkspace();
    } catch (uploadError) {
      setError(getErrorMessage(uploadError));
    } finally {
      setIsBusy(false);
      event.target.value = "";
    }
  };

  const handleDownload = async (file: StoredFile) => {
    setIsBusy(true);
    setError("");
    try {
      const blob = await downloadFile(file.id);
      const objectUrl = window.URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = objectUrl;
      anchor.download = file.original_name;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => window.URL.revokeObjectURL(objectUrl), 1000);
    } catch (downloadError) {
      setError(getErrorMessage(downloadError));
    } finally {
      setIsBusy(false);
    }
  };

  const handleMoveToRecycleBin = async (file: StoredFile) => {
    if (!window.confirm(`Move “${file.original_name}” to the recycle bin?`)) return;
    setIsBusy(true);
    setError("");
    try {
      await moveFileToRecycleBin(file.id);
      setNotice("File moved to the recycle bin.");
      await loadWorkspace();
    } catch (actionError) {
      setError(getErrorMessage(actionError));
    } finally {
      setIsBusy(false);
    }
  };

  const handleRestore = async (file: StoredFile) => {
    setIsBusy(true);
    setError("");
    try {
      await restoreFile(file.id);
      setNotice(`“${file.original_name}” restored.`);
      await loadWorkspace();
    } catch (actionError) {
      setError(getErrorMessage(actionError));
    } finally {
      setIsBusy(false);
    }
  };

  const handlePermanentDelete = async (file: StoredFile) => {
    if (!window.confirm(`Permanently delete “${file.original_name}”? This cannot be undone.`)) return;
    setIsBusy(true);
    setError("");
    try {
      await permanentlyDeleteFile(file.id);
      setNotice("File permanently deleted.");
      await loadWorkspace();
    } catch (actionError) {
      setError(getErrorMessage(actionError));
    } finally {
      setIsBusy(false);
    }
  };

  const openFolder = (folder: CloudFolder) => {
    setIsLoading(true);
    setBreadcrumbs((current) => [...current, { id: folder.id, name: folder.name }]);
  };

  const navigateToBreadcrumb = (index: number) => {
    setIsLoading(true);
    setBreadcrumbs((current) => current.slice(0, index + 1));
  };

  const changeView = (nextView: WorkspaceView) => {
    setIsLoading(true);
    setView(nextView);
    setNotice("");
    setError("");
  };

  return (
    <main className="min-h-screen bg-[#080d19] text-slate-100">
      <header className="sticky top-0 z-20 border-b border-white/[0.07] bg-[#0b1220]/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between px-5 py-4 sm:px-8">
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

      {view === "files" && (
        <div className="mx-auto max-w-[1440px] px-5 pt-8 sm:px-8">
          <div className="relative overflow-hidden rounded-[28px] border border-indigo-300/15 bg-gradient-to-br from-indigo-500/20 via-[#17233b] to-[#101827] p-6 sm:p-8">
            <div className="pointer-events-none absolute -right-12 -top-16 h-64 w-64 rounded-full bg-indigo-400/10 blur-3xl" />
            <div className="relative flex flex-col justify-between gap-6 md:flex-row md:items-center">
              <div className="max-w-2xl">
                <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.22em] text-indigo-200/80">Your personal cloud space</p>
                <h1 className="text-3xl font-semibold tracking-tight text-white sm:text-4xl">Everything you need, in one place.</h1>
                <p className="mt-3 max-w-xl text-sm leading-6 text-slate-300">Keep important files close, organize them into folders, and pick up right where you left off.</p>
              </div>
              <div className="flex shrink-0 flex-wrap gap-2">
                <button type="button" onClick={() => setIsCreatingFolder(true)} className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/[0.06] px-4 py-3 text-sm font-medium text-white transition hover:bg-white/[0.11]">
                  <FolderPlus size={16} /> New folder
                </button>
                <button type="button" onClick={() => uploadInputRef.current?.click()} disabled={isBusy} className="inline-flex items-center gap-2 rounded-xl bg-indigo-400 px-4 py-3 text-sm font-semibold text-[#101827] transition hover:bg-indigo-300 disabled:opacity-60">
                  <Upload size={16} /> Upload files
                </button>
              </div>
            </div>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <div className="rounded-2xl border border-white/[0.08] bg-[#101827] p-4">
              <div className="flex items-center justify-between text-slate-400"><span className="text-xs font-medium">Files stored</span><File size={17} className="text-indigo-300" /></div>
              <p className="mt-3 text-2xl font-semibold tracking-tight text-white">{usage.file_count}</p>
              <p className="mt-1 text-xs text-slate-500">Active files in your library</p>
            </div>
            <div className="rounded-2xl border border-white/[0.08] bg-[#101827] p-4">
              <div className="flex items-center justify-between text-slate-400"><span className="text-xs font-medium">Folders here</span><Folder size={17} className="text-amber-200" /></div>
              <p className="mt-3 text-2xl font-semibold tracking-tight text-white">{folders.length}</p>
              <p className="mt-1 text-xs text-slate-500">In the current location</p>
            </div>
            <div className="rounded-2xl border border-white/[0.08] bg-[#101827] p-4">
              <div className="flex items-center justify-between text-slate-400"><span className="text-xs font-medium">Storage used</span><HardDrive size={17} className="text-emerald-300" /></div>
              <p className="mt-3 text-2xl font-semibold tracking-tight text-white">{formatBytes(usage.used_bytes)}</p>
              <p className="mt-1 text-xs text-slate-500">Across your active files</p>
            </div>
          </div>
        </div>
      )}

      <div className="mx-auto grid max-w-[1440px] gap-8 px-5 py-8 sm:px-8 lg:grid-cols-[240px_minmax(0,1fr)]">
        <aside className="space-y-6">
          <div>
            <p className="mb-3 px-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">Workspace</p>
            <nav className="space-y-1">
              <button
                type="button"
                onClick={() => changeView("files")}
                className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm transition ${view === "files" ? "bg-indigo-500/15 font-medium text-indigo-200" : "text-slate-400 hover:bg-white/[0.04] hover:text-white"}`}
              >
                <Folder size={17} /> My files
              </button>
              <button
                type="button"
                onClick={() => changeView("recycle")}
                className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm transition ${view === "recycle" ? "bg-indigo-500/15 font-medium text-indigo-200" : "text-slate-400 hover:bg-white/[0.04] hover:text-white"}`}
              >
                <Trash2 size={17} /> Recycle bin
              </button>
            </nav>
          </div>

          <div className="rounded-2xl border border-indigo-300/10 bg-gradient-to-br from-indigo-400/[0.10] to-[#101827] p-4">
            <div className="flex items-center gap-2 text-slate-200"><Cloud size={17} className="text-indigo-300" /><span className="text-sm font-medium">Your private space</span></div>
            <p className="mt-3 text-xs leading-5 text-slate-400">Your files are private to your account. Share individual files only when you choose to.</p>
          </div>
        </aside>

        <section className="min-w-0">
          <div className="mb-6 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-indigo-300">Workspace</p>
              <h2 className="mt-1 text-xl font-semibold tracking-tight text-white">{view === "recycle" ? "Recycle bin" : "Your files"}</h2>
              <p className="mt-1 text-sm text-slate-400">{view === "recycle" ? "Restore files or permanently remove them from your storage." : "Browse and manage the files in this location."}</p>
            </div>
            {view === "files" && <input ref={uploadInputRef} type="file" multiple className="hidden" onChange={handleUpload} />}
          </div>

          {error && (
            <div role="alert" className="mb-4 rounded-xl border border-rose-400/20 bg-rose-400/[0.07] px-4 py-3 text-sm text-rose-200">
              {error}
            </div>
          )}
          {notice && !error && (
            <div role="status" className="mb-4 rounded-xl border border-emerald-400/20 bg-emerald-400/[0.07] px-4 py-3 text-sm text-emerald-200">
              {notice}
            </div>
          )}

          {isCreatingFolder && view === "files" && (
            <form onSubmit={handleCreateFolder} className="mb-5 flex flex-col gap-3 rounded-2xl border border-indigo-400/20 bg-[#101827] p-4 sm:flex-row">
              <input
                autoFocus
                value={folderName}
                onChange={(event) => setFolderName(event.target.value)}
                placeholder="Folder name"
                maxLength={255}
                className="min-w-0 flex-1 rounded-lg border border-white/10 bg-[#0b1220] px-3 py-2.5 text-sm text-white outline-none placeholder:text-slate-600 focus:border-indigo-400/60"
              />
              <div className="flex gap-2">
                <button type="button" onClick={() => { setIsCreatingFolder(false); setFolderName(""); }} className="rounded-lg px-3 py-2 text-sm text-slate-400 hover:bg-white/[0.05] hover:text-white">
                  Cancel
                </button>
                <button type="submit" disabled={!folderName.trim() || isBusy} className="rounded-lg bg-indigo-500 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-400 disabled:opacity-50">
                  Create folder
                </button>
              </div>
            </form>
          )}

          {view === "files" && (
            <div className="mb-4 flex flex-wrap items-center gap-1 text-sm text-slate-500">
              {breadcrumbs.map((crumb, index) => (
                <span key={crumb.id ?? "root"} className="inline-flex items-center gap-1">
                  {index > 0 && <ChevronRight size={14} />}
                  <button
                    type="button"
                    onClick={() => navigateToBreadcrumb(index)}
                    className={index === breadcrumbs.length - 1 ? "font-medium text-slate-200" : "transition hover:text-white"}
                  >
                    {crumb.name}
                  </button>
                </span>
              ))}
            </div>
          )}

          <div className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#101827]">
            <div className="flex items-center justify-between border-b border-white/[0.07] px-5 py-4">
              <div>
                <h2 className="text-sm font-semibold text-slate-200">{view === "recycle" ? "Deleted files" : "Files and folders"}</h2>
                <p className="mt-1 text-xs text-slate-500">{view === "recycle" ? `${files.length} items` : `${folders.length + files.length} items in this folder`}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setIsLoading(true);
                  void loadWorkspace();
                }}
                disabled={isLoading || isBusy}
                aria-label="Refresh files"
                className="rounded-lg p-2 text-slate-400 transition hover:bg-white/[0.05] hover:text-white disabled:opacity-50"
              >
                <RotateCcw size={16} />
              </button>
            </div>

            {isLoading ? (
              <div className="flex items-center justify-center gap-3 px-6 py-16 text-sm text-slate-400">
                <LoaderCircle size={18} className="animate-spin" /> Loading your files…
              </div>
            ) : folders.length === 0 && files.length === 0 ? (
              <div className="px-6 py-16 text-center">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.03] text-indigo-200">
                  {view === "recycle" ? <Trash2 size={22} /> : <Cloud size={22} />}
                </div>
                <h3 className="mt-4 text-sm font-semibold text-slate-200">{view === "recycle" ? "Recycle bin is empty" : "No files here yet"}</h3>
                <p className="mx-auto mt-2 max-w-sm text-xs leading-5 text-slate-500">
                  {view === "recycle" ? "Files you move to the recycle bin will appear here." : "Upload a file or create a folder to start building your cloud library."}
                </p>
              </div>
            ) : (
              <div className="divide-y divide-white/[0.05]">
                {folders.map((folder) => (
                  <button
                    type="button"
                    key={folder.id}
                    onClick={() => openFolder(folder)}
                    className="flex w-full items-center gap-3 px-5 py-4 text-left transition hover:bg-white/[0.035]"
                  >
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-400/10 text-amber-200"><Folder size={18} /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-slate-200">{folder.name}</span>
                      <span className="mt-1 block text-xs text-slate-500">Folder · Updated {formatDate(folder.updated_at)}</span>
                    </span>
                    <ChevronRight size={16} className="text-slate-600" />
                  </button>
                ))}
                {files.map((file) => (
                  <div key={file.id} className="flex items-center gap-3 px-5 py-4 transition hover:bg-white/[0.02]">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-400/10 text-indigo-200"><File size={18} /></span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-slate-200">{file.original_name}</p>
                      <p className="mt-1 text-xs text-slate-500">{formatBytes(file.size_bytes)} · {formatDate(view === "recycle" && file.deleted_at ? file.deleted_at : file.created_at)}</p>
                    </div>
                    {view === "recycle" ? (
                      <div className="flex shrink-0 items-center gap-1">
                        <button type="button" onClick={() => void handleRestore(file)} disabled={isBusy} title="Restore file" aria-label={`Restore ${file.original_name}`} className="rounded-lg p-2 text-slate-400 hover:bg-emerald-400/10 hover:text-emerald-200 disabled:opacity-50"><RotateCcw size={16} /></button>
                        <button type="button" onClick={() => void handlePermanentDelete(file)} disabled={isBusy} title="Permanently delete" aria-label={`Permanently delete ${file.original_name}`} className="rounded-lg p-2 text-slate-400 hover:bg-rose-400/10 hover:text-rose-200 disabled:opacity-50"><Trash2 size={16} /></button>
                      </div>
                    ) : (
                      <div className="flex shrink-0 items-center gap-1">
                        <button type="button" onClick={() => setVersioningFile(file)} disabled={isBusy} title="Version history" aria-label={`Version history for ${file.original_name}`} className="rounded-lg p-2 text-slate-400 hover:bg-indigo-400/10 hover:text-indigo-200 disabled:opacity-50"><History size={16} /></button>
                        <button type="button" onClick={() => setSharingFile(file)} disabled={isBusy} title="Share file" aria-label={`Share ${file.original_name}`} className="rounded-lg p-2 text-slate-400 hover:bg-indigo-400/10 hover:text-indigo-200 disabled:opacity-50"><Share2 size={16} /></button>
                        <button type="button" onClick={() => void handleDownload(file)} disabled={isBusy} title="Download file" aria-label={`Download ${file.original_name}`} className="rounded-lg p-2 text-slate-400 hover:bg-indigo-400/10 hover:text-indigo-200 disabled:opacity-50"><ArrowDownToLine size={16} /></button>
                        <button type="button" onClick={() => void handleMoveToRecycleBin(file)} disabled={isBusy} title="Move to recycle bin" aria-label={`Move ${file.original_name} to recycle bin`} className="rounded-lg p-2 text-slate-400 hover:bg-rose-400/10 hover:text-rose-200 disabled:opacity-50"><Trash2 size={16} /></button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
          <p className="mt-4 text-center text-[11px] text-slate-600">Your files are private and only visible to your account.</p>
        </section>
      </div>
      {sharingFile && (
        <ShareDialog
          file={sharingFile}
          onClose={() => setSharingFile(null)}
        />
      )}
      {versioningFile && (
        <FileVersionsDialog
          file={versioningFile}
          onClose={() => setVersioningFile(null)}
          onChanged={() => { void loadWorkspace(); }}
        />
      )}
    </main>
  );
}
