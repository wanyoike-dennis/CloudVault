import { useCallback, useEffect, useRef, useState, type FormEvent, type ChangeEvent } from "react";
import axios from "axios";
import {
  ArrowDownToLine,
  Download,
  FolderInput,
  X,
  ChevronRight,
  Cloud,
  File,
  Eye,
  Folder,
  FolderPlus,
  HardDrive,
  History,
  LoaderCircle,
  LogOut,
  RotateCcw,
  Search,
  Share2,
  Star,
  Clock3,
  Trash2,
  Upload,
  UserRound,
  Users,
} from "lucide-react";
import { useAuth } from "../context/useAuth";
import ShareDialog from "../components/ShareDialog";
import FileVersionsDialog from "../components/FileVersionsDialog";
import FilePreviewDialog from "../components/FilePreviewDialog";
import { canPreviewFile, type PreviewFile } from "../utils/filePreview";
import {
  createFolder,
  bulkDeleteFiles,
  bulkMoveFiles,
  bulkPermanentlyDeleteFiles,
  bulkRestoreFiles,
  downloadFilesArchive,
  listAllFolders,
  downloadFile,
  getStorageUsage,
  listFiles,
  listFolders,
  listRecycleBin,
  moveFileToRecycleBin,
  permanentlyDeleteFile,
  restoreFile,
  uploadFile,
  listRecentFiles,
  listSharedWithMe,
  downloadSharedWithMe,
  listStarredFiles,
  searchWorkspace,
  starFile,
  unstarFile,
  type Folder as CloudFolder,
  type StoredFile,
  type SharedWithMeFile,
  type StorageUsage,
} from "../services/files";

type WorkspaceView = "files" | "recycle" | "starred" | "recent" | "search" | "shared";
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
  const [searchQuery, setSearchQuery] = useState("");
  const [starredIds, setStarredIds] = useState<Set<string>>(new Set());
  const [breadcrumbs, setBreadcrumbs] = useState<Breadcrumb[]>([
    { id: null, name: "My files" },
  ]);
  const currentFolderId = breadcrumbs[breadcrumbs.length - 1]?.id ?? null;
  const [folders, setFolders] = useState<CloudFolder[]>([]);
  const [files, setFiles] = useState<StoredFile[]>([]);
  const [sharedFiles, setSharedFiles] = useState<SharedWithMeFile[]>([]);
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
  const [previewFile, setPreviewFile] = useState<PreviewFile | null>(null);
  const [selectedFileIds, setSelectedFileIds] = useState<Set<string>>(new Set());
  const [selectedFolderIds, setSelectedFolderIds] = useState<Set<string>>(new Set());
  const [isSelectionMode, setIsSelectionMode] = useState(false);
  const [isMoveDialogOpen, setIsMoveDialogOpen] = useState(false);
  const [moveFolders, setMoveFolders] = useState<CloudFolder[]>([]);
  const [destinationFolderId, setDestinationFolderId] = useState("");

  const loadWorkspace = useCallback(async () => {
    try {
      const [nextUsage, starredFiles] = await Promise.all([
        getStorageUsage(),
        listStarredFiles(),
      ]);
      setUsage(nextUsage);
      setStarredIds(new Set(starredFiles.map((file) => file.id)));

      if (view === "recycle") {
        setFiles(await listRecycleBin());
        setFolders([]);
      } else if (view === "starred") {
        setFiles(starredFiles);
        setFolders([]);
      } else if (view === "recent") {
        setFiles(await listRecentFiles());
        setFolders([]);
      } else if (view === "shared") {
        setSharedFiles(await listSharedWithMe());
        setFiles([]);
        setFolders([]);
      } else if (view === "search" && searchQuery.trim()) {
        const results = await searchWorkspace(searchQuery.trim());
        setFiles(results.files);
        setFolders(results.folders);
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
  }, [currentFolderId, searchQuery, view]);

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

  const handleDownloadShared = async (file: SharedWithMeFile) => {
    setIsBusy(true);
    setError("");
    try {
      const blob = await downloadSharedWithMe(file.share_id);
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
    setSelectedFileIds(new Set());
    setSelectedFolderIds(new Set());
    setIsSelectionMode(false);
    setIsLoading(true);
    setView("files");
    setBreadcrumbs((current) => [...current, { id: folder.id, name: folder.name }]);
  };

  const navigateToBreadcrumb = (index: number) => {
    setSelectedFileIds(new Set());
    setSelectedFolderIds(new Set());
    setIsSelectionMode(false);
    setIsLoading(true);
    setBreadcrumbs((current) => current.slice(0, index + 1));
  };

  const changeView = (nextView: WorkspaceView) => {
    setSelectedFileIds(new Set());
    setSelectedFolderIds(new Set());
    setIsSelectionMode(false);
    setIsLoading(true);
    setView(nextView);
    setNotice("");
    setError("");
    if (nextView === "files") setBreadcrumbs([{ id: null, name: "My files" }]);
  };


  const selectedItemCount = selectedFileIds.size + selectedFolderIds.size;
  const allItemsSelected = files.length + folders.length > 0
    && files.every((file) => selectedFileIds.has(file.id))
    && folders.every((folder) => selectedFolderIds.has(folder.id));

  const toggleFileSelection = (fileId: string) => {
    setSelectedFileIds((current) => {
      const next = new Set(current);
      if (next.has(fileId)) next.delete(fileId);
      else next.add(fileId);
      return next;
    });
  };

  const toggleFolderSelection = (folderId: string) => {
    setSelectedFolderIds((current) => {
      const next = new Set(current);
      if (next.has(folderId)) next.delete(folderId);
      else next.add(folderId);
      return next;
    });
  };

  const toggleAllItems = () => {
    if (allItemsSelected) {
      setSelectedFileIds(new Set());
      setSelectedFolderIds(new Set());
    } else {
      setSelectedFileIds(new Set(files.map((file) => file.id)));
      setSelectedFolderIds(new Set(folders.map((folder) => folder.id)));
    }
  };

  const handleBulkDownload = async () => {
    const fileIds = [...selectedFileIds];
    if (fileIds.length === 0) return;
    setIsBusy(true);
    setError("");
    try {
      const blob = await downloadFilesArchive(fileIds);
      const objectUrl = window.URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = objectUrl;
      anchor.download = "cloudvault-files.zip";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => window.URL.revokeObjectURL(objectUrl), 1000);
      setNotice(`${fileIds.length} files downloaded as a ZIP archive.`);
    } catch (actionError) {
      setError(getErrorMessage(actionError));
    } finally {
      setIsBusy(false);
    }
  };

  const openBulkMoveDialog = async () => {
    setIsBusy(true);
    setError("");
    try {
      setMoveFolders(await listAllFolders());
      setDestinationFolderId("");
      setIsMoveDialogOpen(true);
    } catch (actionError) {
      setError(getErrorMessage(actionError));
    } finally {
      setIsBusy(false);
    }
  };

  const handleBulkMove = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const fileIds = [...selectedFileIds];
    const folderIds = [...selectedFolderIds];
    if (fileIds.length + folderIds.length === 0) return;
    setIsBusy(true);
    setError("");
    try {
      await bulkMoveFiles(fileIds, destinationFolderId || null, folderIds);
      setNotice(`${fileIds.length + folderIds.length} selected items moved successfully.`);
      setSelectedFileIds(new Set());
      setSelectedFolderIds(new Set());
      setIsSelectionMode(false);
      setIsMoveDialogOpen(false);
      await loadWorkspace();
    } catch (actionError) {
      setError(getErrorMessage(actionError));
    } finally {
      setIsBusy(false);
    }
  };

  const handleBulkDelete = async () => {
    const fileIds = [...selectedFileIds];
    if (fileIds.length === 0) return;
    if (!window.confirm(`Move ${fileIds.length} selected files to the recycle bin?`)) return;
    setIsBusy(true);
    setError("");
    try {
      await bulkDeleteFiles(fileIds);
      setNotice(`${fileIds.length} files moved to the recycle bin.`);
      setSelectedFileIds(new Set());
      setSelectedFolderIds(new Set());
      setIsSelectionMode(false);
      await loadWorkspace();
    } catch (actionError) {
      setError(getErrorMessage(actionError));
    } finally {
      setIsBusy(false);
    }
  };

  const handleBulkRestore = async () => {
    const fileIds = [...selectedFileIds];
    if (fileIds.length === 0) return;
    setIsBusy(true);
    setError("");
    try {
      await bulkRestoreFiles(fileIds);
      setNotice(`${fileIds.length} files restored.`);
      setSelectedFileIds(new Set());
      setSelectedFolderIds(new Set());
      setIsSelectionMode(false);
      await loadWorkspace();
    } catch (actionError) {
      setError(getErrorMessage(actionError));
    } finally {
      setIsBusy(false);
    }
  };

  const handleBulkPermanentDelete = async () => {
    const fileIds = [...selectedFileIds];
    if (fileIds.length === 0) return;
    if (!window.confirm(`Permanently delete ${fileIds.length} selected files? This cannot be undone.`)) return;
    setIsBusy(true);
    setError("");
    try {
      await bulkPermanentlyDeleteFiles(fileIds);
      setNotice(`${fileIds.length} files permanently deleted.`);
      setSelectedFileIds(new Set());
      setSelectedFolderIds(new Set());
      setIsSelectionMode(false);
      await loadWorkspace();
    } catch (actionError) {
      setError(getErrorMessage(actionError));
    } finally {
      setIsBusy(false);
    }
  };

  const getFolderPath = (folder: CloudFolder): string => {
    const names = [folder.name];
    let parentId = folder.parent_id;
    while (parentId) {
      const parent = moveFolders.find((item) => item.id === parentId);
      if (!parent) break;
      names.unshift(parent.name);
      parentId = parent.parent_id;
    }
    return names.join(" / ");
  };

  const handleSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!searchQuery.trim()) return;
    setSelectedFileIds(new Set());
    setSelectedFolderIds(new Set());
    setIsSelectionMode(false);
    setIsLoading(true);
    setView("search");
    setNotice("");
    setError("");
  };

  const handleToggleStar = async (file: StoredFile) => {
    setIsBusy(true);
    setError("");
    try {
      if (starredIds.has(file.id)) {
        await unstarFile(file.id);
        setStarredIds((current) => {
          const next = new Set(current);
          next.delete(file.id);
          return next;
        });
        setNotice("Removed from starred files.");
      } else {
        await starFile(file.id);
        setStarredIds((current) => new Set(current).add(file.id));
        setNotice("Added to starred files.");
      }
      if (view === "starred") await loadWorkspace();
    } catch (actionError) {
      setError(getErrorMessage(actionError));
    } finally {
      setIsBusy(false);
    }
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

      <div className="mx-auto grid max-w-[1440px] gap-8 px-5 py-8 sm:px-8 lg:grid-cols-[240px_minmax(0,1fr)]">
        <aside className="flex flex-col gap-6 lg:min-h-[calc(100vh-9rem)]">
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
                onClick={() => changeView("recent")}
                className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm transition ${view === "recent" ? "bg-indigo-500/15 font-medium text-indigo-200" : "text-slate-400 hover:bg-white/[0.04] hover:text-white"}`}
              >
                <Clock3 size={17} /> Recent
              </button>
              <button
                type="button"
                onClick={() => changeView("starred")}
                className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm transition ${view === "starred" ? "bg-indigo-500/15 font-medium text-indigo-200" : "text-slate-400 hover:bg-white/[0.04] hover:text-white"}`}
              >
                <Star size={17} /> Starred
              </button>
              <button
                type="button"
                onClick={() => changeView("shared")}
                className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm transition ${view === "shared" ? "bg-indigo-500/15 font-medium text-indigo-200" : "text-slate-400 hover:bg-white/[0.04] hover:text-white"}`}
              >
                <Users size={17} /> Shared with me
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

          <div className="mt-auto rounded-xl border border-white/[0.08] bg-[#101827] p-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-medium text-slate-200">
                <HardDrive size={16} className="text-indigo-300" />
                Storage
              </div>
              <span className="text-xs text-slate-500">{usage.file_count} files</span>
            </div>
            <p className="mt-3 text-lg font-semibold tracking-tight text-white">{formatBytes(usage.used_bytes)}</p>
            <p className="mt-1 text-xs text-slate-500">Used by your stored files</p>
          </div>
        </aside>

        <section className="min-w-0">
          <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <p className="text-xs font-medium text-indigo-300">{view === "recycle" ? "STORAGE" : view === "search" ? "SEARCH" : view === "shared" ? "COLLABORATION" : "YOUR WORKSPACE"}</p>
              <h1 className="mt-1 text-2xl font-semibold tracking-tight text-white">{view === "recycle" ? "Recycle bin" : view === "starred" ? "Starred" : view === "recent" ? "Recent" : view === "shared" ? "Shared with me" : view === "search" ? "Search results" : "My files"}</h1>
              <p className="mt-1 text-sm text-slate-400">{view === "recycle" ? "Restore deleted files or permanently remove them." : view === "starred" ? "Your bookmarked files, all in one place." : view === "recent" ? "Files you have uploaded or modified recently." : view === "shared" ? "Files other CloudVault users have shared directly with you." : view === "search" ? `Matching files and folders for “${searchQuery}”.` : "Organize, access and manage your stored files."}</p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {view === "files" && (
                <>
                  <button type="button" onClick={() => setIsCreatingFolder(true)} className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-white/[0.03] px-3.5 py-2.5 text-sm font-medium text-slate-200 transition hover:border-white/20 hover:bg-white/[0.07]">
                    <FolderPlus size={16} /> New folder
                  </button>
                  <button type="button" onClick={() => uploadInputRef.current?.click()} disabled={isBusy} className="inline-flex items-center gap-2 rounded-lg bg-indigo-500 px-3.5 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-400 disabled:opacity-50">
                    <Upload size={16} /> Upload
                  </button>
                  <input ref={uploadInputRef} type="file" multiple className="hidden" onChange={handleUpload} />
                </>
              )}
            </div>
          </div>

          <form onSubmit={handleSearch} className="mb-5 flex max-w-xl items-center gap-2 rounded-xl border border-white/10 bg-[#101827] px-3 py-2 focus-within:border-indigo-400/50">
            <Search size={17} className="shrink-0 text-slate-500" />
            <input value={searchQuery} onChange={(event) => setSearchQuery(event.target.value)} placeholder="Search files and folders..." className="min-w-0 flex-1 bg-transparent text-sm text-white outline-none placeholder:text-slate-500" />
            <button type="submit" disabled={!searchQuery.trim()} className="rounded-lg bg-indigo-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-400 disabled:opacity-40">Search</button>
          </form>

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
                <h2 className="text-sm font-semibold text-slate-200">{view === "recycle" ? "Deleted files" : view === "starred" ? "Starred files" : view === "recent" ? "Recently modified" : view === "shared" ? "Files shared with you" : view === "search" ? "Search matches" : "All items"}</h2>
                <p className="mt-1 text-xs text-slate-500">{`${(view === "shared" ? sharedFiles.length : folders.length + files.length)} items`}</p>
              </div>
              <div className="flex items-center gap-2">
                {files.length + folders.length > 0 && view !== "shared" && !isSelectionMode && (
                  <button type="button" onClick={() => setIsSelectionMode(true)} disabled={isBusy || isLoading} className="rounded-lg border border-white/10 px-3 py-2 text-xs font-medium text-slate-300 transition hover:border-white/20 hover:bg-white/[0.05] hover:text-white disabled:opacity-50">
                    Select
                  </button>
                )}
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
            </div>


            {files.length + folders.length > 0 && view !== "shared" && isSelectionMode && (
              <div className="flex flex-wrap items-center gap-2 border-b border-white/[0.07] bg-[#0d1524] px-4 py-3 sm:px-5">
                <label className="mr-2 inline-flex items-center gap-2 text-xs font-medium text-slate-300">
                  <input
                    type="checkbox"
                    checked={allItemsSelected}
                    onChange={toggleAllItems}
                    disabled={isBusy}
                    className="h-4 w-4 rounded border-white/20 bg-[#0b1220] accent-indigo-500"
                  />
                  Select all
                </label>
                <span className="mr-auto text-xs text-slate-500">{selectedItemCount} selected</span>
                {selectedItemCount > 0 && (
                  <>
                    {view === "recycle" ? (
                      <>
                        <button type="button" onClick={() => void handleBulkRestore()} disabled={isBusy} className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/20 px-3 py-2 text-xs font-medium text-emerald-200 hover:bg-emerald-400/10 disabled:opacity-50">
                          <RotateCcw size={14} /> Restore
                        </button>
                        <button type="button" onClick={() => void handleBulkPermanentDelete()} disabled={isBusy} className="inline-flex items-center gap-1.5 rounded-lg border border-rose-400/20 px-3 py-2 text-xs font-medium text-rose-200 hover:bg-rose-400/10 disabled:opacity-50">
                          <Trash2 size={14} /> Delete permanently
                        </button>
                      </>
                    ) : (
                      <>
                        {selectedFileIds.size > 0 && <button type="button" onClick={() => void handleBulkDownload()} disabled={isBusy} className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-white/[0.06] disabled:opacity-50">
                          <Download size={14} /> Download files
                        </button>}
                        <button type="button" onClick={() => void openBulkMoveDialog()} disabled={isBusy} className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-white/[0.06] disabled:opacity-50">
                          <FolderInput size={14} /> Move
                        </button>
                        {selectedFileIds.size > 0 && selectedFolderIds.size === 0 && <button type="button" onClick={() => void handleBulkDelete()} disabled={isBusy} className="inline-flex items-center gap-1.5 rounded-lg border border-rose-400/20 px-3 py-2 text-xs font-medium text-rose-200 hover:bg-rose-400/10 disabled:opacity-50">
                          <Trash2 size={14} /> Move to bin
                        </button>}
                      </>
                    )}
                  </>
                )}
                <button type="button" onClick={() => { setSelectedFileIds(new Set()); setSelectedFolderIds(new Set()); setIsSelectionMode(false); }} disabled={isBusy} aria-label="Cancel selection" title="Cancel selection" className="rounded-lg p-2 text-slate-500 hover:bg-white/[0.06] hover:text-white disabled:opacity-50">
                  <X size={15} />
                </button>
              </div>
            )}

            {isLoading ? (
              <div className="flex items-center justify-center gap-3 px-6 py-16 text-sm text-slate-400">
                <LoaderCircle size={18} className="animate-spin" /> Loading your files…
              </div>
            ) : view === "shared" ? (
              sharedFiles.length === 0 ? (
                <div className="px-6 py-16 text-center">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.03] text-indigo-200"><Users size={22} /></div>
                  <h3 className="mt-4 text-sm font-semibold text-slate-200">Nothing shared with you yet</h3>
                  <p className="mx-auto mt-2 max-w-sm text-xs leading-5 text-slate-500">When someone shares a file with your CloudVault email, it will appear here.</p>
                </div>
              ) : (
                <div>
                  <div className="hidden grid-cols-[minmax(0,1fr)_100px_150px_150px_100px] gap-4 border-b border-white/[0.06] bg-white/[0.02] px-5 py-3 text-[11px] font-semibold uppercase tracking-wider text-slate-500 md:grid">
                    <span>Name</span><span>Size</span><span>Shared by</span><span>Shared date</span><span className="text-right">Actions</span>
                  </div>
                  <div className="divide-y divide-white/[0.05]">
                    {sharedFiles.map((file) => (
                      <div key={file.share_id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3.5 transition hover:bg-white/[0.025] sm:px-5 md:grid-cols-[minmax(0,1fr)_100px_150px_150px_100px] md:gap-4">
                        <div className="flex min-w-0 items-center gap-3">
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-400/10 text-indigo-200"><File size={18} /></span>
                          <div className="min-w-0"><p className="truncate text-sm font-medium text-slate-200">{file.original_name}</p><p className="mt-0.5 truncate text-xs text-slate-500 md:hidden">{formatBytes(file.size_bytes)} · From {file.owner_name} · {formatDate(file.shared_at)}</p></div>
                        </div>
                        <span className="hidden text-xs text-slate-400 md:block">{formatBytes(file.size_bytes)}</span>
                        <span className="hidden min-w-0 text-xs text-slate-400 md:block"><span className="block truncate">{file.owner_name}</span><span className="mt-1 block truncate text-slate-500">{file.owner_email}</span></span>
                        <span className="hidden text-xs text-slate-400 md:block">{formatDate(file.shared_at)}</span>
                        <div className="flex justify-end gap-0.5">{canPreviewFile(file) && <button type="button" onClick={() => setPreviewFile({ id: file.share_id, original_name: file.original_name, mime_type: file.mime_type, size_bytes: file.size_bytes, loadBlob: () => downloadSharedWithMe(file.share_id) })} title="Preview file" aria-label={`Preview ${file.original_name}`} className="rounded-lg p-2 text-slate-400 hover:bg-indigo-400/10 hover:text-indigo-200"><Eye size={16} /></button>}<button type="button" onClick={() => void handleDownloadShared(file)} disabled={isBusy} title="Download shared file" aria-label={`Download ${file.original_name}`} className="rounded-lg p-2 text-slate-400 hover:bg-indigo-400/10 hover:text-indigo-200 disabled:opacity-50"><ArrowDownToLine size={16} /></button></div>
                      </div>
                    ))}
                  </div>
                </div>
              )
            ) : folders.length === 0 && files.length === 0 ? (
              <div className="px-6 py-16 text-center">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.03] text-indigo-200">
                  {view === "recycle" ? <Trash2 size={22} /> : <Cloud size={22} />}
                </div>
                <h3 className="mt-4 text-sm font-semibold text-slate-200">{view === "recycle" ? "Recycle bin is empty" : view === "starred" ? "No starred files yet" : view === "recent" ? "No recent files yet" : view === "search" ? "No matching files or folders" : "No files here yet"}</h3>
                <p className="mx-auto mt-2 max-w-sm text-xs leading-5 text-slate-500">
                  {view === "recycle" ? "Files you move to the recycle bin will appear here." : view === "starred" ? "Use the star action on a file to keep it close at hand." : view === "recent" ? "Files you upload or modify will appear here." : view === "search" ? "Try a different search term." : "Upload a file or create a folder to start building your cloud library."}
                </p>
              </div>
            ) : (
              <div>
                <div className="hidden grid-cols-[minmax(0,1fr)_130px_170px_150px] gap-4 border-b border-white/[0.06] bg-white/[0.02] px-5 py-3 text-[11px] font-semibold uppercase tracking-wider text-slate-500 md:grid">
                  <span>Name</span><span>Size</span><span>Last modified</span><span className="text-right">Actions</span>
                </div>
                <div className="divide-y divide-white/[0.05]">
                  {folders.map((folder) => (
                    <div key={folder.id} className="group grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3.5 transition hover:bg-white/[0.025] sm:px-5 md:grid-cols-[minmax(0,1fr)_130px_170px_150px] md:gap-4">
                      <div className="flex min-w-0 items-center gap-3">
                      {isSelectionMode && <input type="checkbox" checked={selectedFolderIds.has(folder.id)} onChange={() => toggleFolderSelection(folder.id)} disabled={isBusy} aria-label={`Select folder ${folder.name}`} className="h-4 w-4 shrink-0 rounded border-white/20 bg-[#0b1220] accent-indigo-500" />}
                      <button type="button" onClick={() => openFolder(folder)} className="flex min-w-0 items-center gap-3 text-left">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-400/10 text-amber-200"><Folder size={18} /></span>
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-medium text-slate-200 group-hover:text-white">{folder.name}</span>
                          <span className="mt-0.5 block text-xs text-slate-500 md:hidden">Folder · {formatDate(folder.updated_at)}</span>
                        </span>
                      </button>
                    </div>
                      <span className="hidden text-xs text-slate-500 md:block">—</span>
                      <span className="hidden text-xs text-slate-400 md:block">{formatDate(folder.updated_at)}</span>
                      <span className="flex justify-end">
                        <button type="button" onClick={() => openFolder(folder)} aria-label={`Open ${folder.name}`} className="rounded-lg p-2 text-slate-500 transition hover:bg-white/[0.06] hover:text-white"><ChevronRight size={16} /></button>
                      </span>
                    </div>
                  ))}
                  {files.map((file) => (
                    <div key={file.id} className="group grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3.5 transition hover:bg-white/[0.025] sm:px-5 md:grid-cols-[minmax(0,1fr)_130px_170px_150px] md:gap-4">
                      <div className="flex min-w-0 items-center gap-3">
                        {isSelectionMode && <input type="checkbox" checked={selectedFileIds.has(file.id)} onChange={() => toggleFileSelection(file.id)} disabled={isBusy} aria-label={`Select ${file.original_name}`} className="h-4 w-4 shrink-0 rounded border-white/20 bg-[#0b1220] accent-indigo-500" />}
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-400/10 text-indigo-200"><File size={18} /></span>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-slate-200 group-hover:text-white">{file.original_name}</p>
                          <p className="mt-0.5 truncate text-xs text-slate-500 md:hidden">{formatBytes(file.size_bytes)} · {formatDate(view === "recycle" && file.deleted_at ? file.deleted_at : file.updated_at)}</p>
                        </div>
                      </div>
                      <span className="hidden text-xs text-slate-400 md:block">{formatBytes(file.size_bytes)}</span>
                      <span className="hidden text-xs text-slate-400 md:block">{formatDate(view === "recycle" && file.deleted_at ? file.deleted_at : file.updated_at)}</span>
                      <div className="flex shrink-0 items-center justify-end gap-0.5">
                        {view === "recycle" ? (
                          <>
                            <button type="button" onClick={() => void handleRestore(file)} disabled={isBusy} title="Restore file" aria-label={`Restore ${file.original_name}`} className="rounded-lg p-2 text-slate-400 hover:bg-emerald-400/10 hover:text-emerald-200 disabled:opacity-50"><RotateCcw size={16} /></button>
                            <button type="button" onClick={() => void handlePermanentDelete(file)} disabled={isBusy} title="Permanently delete" aria-label={`Permanently delete ${file.original_name}`} className="rounded-lg p-2 text-slate-400 hover:bg-rose-400/10 hover:text-rose-200 disabled:opacity-50"><Trash2 size={16} /></button>
                          </>
                        ) : (
                          <>
                            {canPreviewFile(file) && <button type="button" onClick={() => setPreviewFile({ id: file.id, original_name: file.original_name, mime_type: file.mime_type, size_bytes: file.size_bytes, loadBlob: () => downloadFile(file.id) })} disabled={isBusy} title="Preview file" aria-label={`Preview ${file.original_name}`} className="rounded-lg p-2 text-slate-400 hover:bg-indigo-400/10 hover:text-indigo-200 disabled:opacity-50"><Eye size={16} /></button>}
                            <button type="button" onClick={() => void handleToggleStar(file)} disabled={isBusy} title={starredIds.has(file.id) ? "Remove from starred" : "Add to starred"} aria-label={starredIds.has(file.id) ? `Remove ${file.original_name} from starred` : `Star ${file.original_name}`} className={`rounded-lg p-2 transition disabled:opacity-50 ${starredIds.has(file.id) ? "text-amber-300 hover:bg-amber-400/10" : "text-slate-400 hover:bg-amber-400/10 hover:text-amber-200"}`}><Star size={16} fill={starredIds.has(file.id) ? "currentColor" : "none"} /></button>
                            <button type="button" onClick={() => setVersioningFile(file)} disabled={isBusy} title="Version history" aria-label={`Version history for ${file.original_name}`} className="rounded-lg p-2 text-slate-400 hover:bg-indigo-400/10 hover:text-indigo-200 disabled:opacity-50"><History size={16} /></button>
                            <button type="button" onClick={() => setSharingFile(file)} disabled={isBusy} title="Share file" aria-label={`Share ${file.original_name}`} className="rounded-lg p-2 text-slate-400 hover:bg-indigo-400/10 hover:text-indigo-200 disabled:opacity-50"><Share2 size={16} /></button>
                            <button type="button" onClick={() => void handleDownload(file)} disabled={isBusy} title="Download file" aria-label={`Download ${file.original_name}`} className="rounded-lg p-2 text-slate-400 hover:bg-indigo-400/10 hover:text-indigo-200 disabled:opacity-50"><ArrowDownToLine size={16} /></button>
                            <button type="button" onClick={() => void handleMoveToRecycleBin(file)} disabled={isBusy} title="Move to recycle bin" aria-label={`Move ${file.original_name} to recycle bin`} className="rounded-lg p-2 text-slate-400 hover:bg-rose-400/10 hover:text-rose-200 disabled:opacity-50"><Trash2 size={16} /></button>
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
          <p className="mt-4 text-center text-[11px] text-slate-600">Your files are private and only visible to your account.</p>
        </section>
      </div>

      {isMoveDialogOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4 py-6 backdrop-blur-sm" onClick={() => setIsMoveDialogOpen(false)}>
          <form onSubmit={handleBulkMove} role="dialog" aria-modal="true" aria-labelledby="bulk-move-title" onClick={(event) => event.stopPropagation()} className="w-full max-w-md rounded-2xl border border-white/10 bg-[#101827] p-5 shadow-2xl">
            <div className="mb-4 flex items-start justify-between gap-4">
              <div>
                <h2 id="bulk-move-title" className="text-base font-semibold text-white">Move selected files</h2>
                <p className="mt-1 text-xs text-slate-400">Choose a destination for {selectedItemCount} selected items.</p>
              </div>
              <button type="button" onClick={() => setIsMoveDialogOpen(false)} aria-label="Close move dialog" className="rounded-lg p-1.5 text-slate-500 hover:bg-white/[0.06] hover:text-white"><X size={18} /></button>
            </div>
            <label htmlFor="bulk-destination-folder" className="mb-2 block text-xs font-medium text-slate-300">Destination</label>
            <select id="bulk-destination-folder" value={destinationFolderId} onChange={(event) => setDestinationFolderId(event.target.value)} className="w-full rounded-lg border border-white/10 bg-[#0b1220] px-3 py-2.5 text-sm text-white outline-none focus:border-indigo-400/60">
              <option value="">My files (root)</option>
              {moveFolders.map((folder) => (
                <option key={folder.id} value={folder.id}>{getFolderPath(folder)}</option>
              ))}
            </select>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => setIsMoveDialogOpen(false)} className="rounded-lg px-3 py-2 text-sm text-slate-400 hover:bg-white/[0.05] hover:text-white">Cancel</button>
              <button type="submit" disabled={isBusy || selectedItemCount === 0} className="rounded-lg bg-indigo-500 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-400 disabled:opacity-50">Move items</button>
            </div>
          </form>
        </div>
      )}

      {previewFile && <FilePreviewDialog file={previewFile} onClose={() => setPreviewFile(null)} />}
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
