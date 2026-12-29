import { useEffect, useState } from "react";
import axios from "axios";
import { Check, Copy, LoaderCircle, Link2, Share2, ShieldCheck, X } from "lucide-react";
import {
  createFileShare,
  listFileShares,
  revokeFileShare,
  listDirectFileShares,
  shareFileWithUser,
  revokeDirectFileShare,
  type DirectFileShare,
  type FileShare,
  type StoredFile,
} from "../services/files";

interface ShareDialogProps {
  file: StoredFile;
  onClose: () => void;
}

function getErrorMessage(error: unknown): string {
  if (axios.isAxiosError<{ detail?: string }>(error)) {
    return error.response?.data?.detail ?? error.message;
  }
  return error instanceof Error ? error.message : "Something went wrong. Please try again.";
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

export default function ShareDialog({ file, onClose }: ShareDialogProps) {
  const [shares, setShares] = useState<FileShare[]>([]);
  const [directShares, setDirectShares] = useState<DirectFileShare[]>([]);
  const [recipientEmail, setRecipientEmail] = useState("");
  const [isSharingDirectly, setIsSharingDirectly] = useState(false);
  const [expiresAt, setExpiresAt] = useState("");
  const [createdUrl, setCreatedUrl] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isCreating, setIsCreating] = useState(false);
  const [revokingId, setRevokingId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const refreshShares = async () => {
    const [result, recipients] = await Promise.all([
      listFileShares(file.id),
      listDirectFileShares(file.id),
    ]);
    setShares(result);
    setDirectShares(recipients);
  };

  const handleShareWithUser = async () => {
    const email = recipientEmail.trim();
    if (!email) return;
    setIsSharingDirectly(true);
    setError("");
    setNotice("");
    try {
      await shareFileWithUser(file.id, email);
      setRecipientEmail("");
      await refreshShares();
      setNotice("File shared with the CloudVault user.");
    } catch (shareError) {
      setError(getErrorMessage(shareError));
    } finally {
      setIsSharingDirectly(false);
    }
  };

  const handleRevokeDirectShare = async (share: DirectFileShare) => {
    if (!window.confirm(`Remove ${share.recipient_email}'s access to this file?`)) return;
    setRevokingId(share.id);
    setError("");
    try {
      await revokeDirectFileShare(file.id, share.id);
      await refreshShares();
      setNotice("Recipient access revoked.");
    } catch (revokeError) {
      setError(getErrorMessage(revokeError));
    } finally {
      setRevokingId("");
    }
  };

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(async () => {
      try {
        const [result, recipients] = await Promise.all([
          listFileShares(file.id),
          listDirectFileShares(file.id),
        ]);
        if (!cancelled) {
          setShares(result);
          setDirectShares(recipients);
        }
      } catch (loadError) {
        if (!cancelled) setError(getErrorMessage(loadError));
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [file.id]);

  const handleCreate = async () => {
    setIsCreating(true);
    setError("");
    setNotice("");
    try {
      const expiry = expiresAt ? new Date(expiresAt).toISOString() : null;
      const created = await createFileShare(file.id, expiry);
      setCreatedUrl(created.share_url);
      setExpiresAt("");
      await refreshShares();
      setNotice("Share link created. Copy it now; the full link is only shown once.");
    } catch (createError) {
      setError(getErrorMessage(createError));
    } finally {
      setIsCreating(false);
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(createdUrl);
      setNotice("Share link copied.");
    } catch {
      setError("Could not copy automatically. Select and copy the link.");
    }
  };

  const handleRevoke = async (share: FileShare) => {
    if (!window.confirm("Revoke this share link? Anyone using it will lose access.")) return;
    setRevokingId(share.id);
    setError("");
    try {
      await revokeFileShare(file.id, share.id);
      await refreshShares();
      setNotice("Share link revoked.");
    } catch (revokeError) {
      setError(getErrorMessage(revokeError));
    } finally {
      setRevokingId("");
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/70 p-4 backdrop-blur-sm" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <section role="dialog" aria-modal="true" aria-labelledby="share-dialog-title" className="my-auto w-full max-w-xl rounded-2xl border border-white/10 bg-[#101827] shadow-2xl shadow-black/40">
        <header className="flex items-start justify-between border-b border-white/[0.07] px-6 py-5">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-400/10 text-indigo-200"><Link2 size={19} /></span>
            <div className="min-w-0">
              <h2 id="share-dialog-title" className="text-base font-semibold text-slate-100">Share file</h2>
              <p className="mt-1 max-w-sm truncate text-xs text-slate-400">{file.original_name}</p>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="Close share dialog" className="rounded-lg p-2 text-slate-400 hover:bg-white/[0.06] hover:text-white"><X size={18} /></button>
        </header>

        <div className="space-y-5 p-6">
          <div className="rounded-xl border border-emerald-400/15 bg-emerald-400/[0.05] p-3">
            <div className="flex items-center gap-2 text-sm font-medium text-emerald-200"><ShieldCheck size={16} /> Read-only access</div>
            <p className="mt-1 text-xs leading-5 text-slate-400">Anyone with the link can view the file details and download it. They cannot edit your original file.</p>
          </div>

          <div>
            <div className="mb-3">
              <h3 className="text-sm font-semibold text-slate-200">Share with a CloudVault user</h3>
              <p className="mt-1 text-xs leading-5 text-slate-500">Enter the email address on their CloudVault account. They will find this file in Shared with me.</p>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                type="email"
                value={recipientEmail}
                onChange={(event) => setRecipientEmail(event.target.value)}
                placeholder="name@example.com"
                aria-label="Recipient email address"
                className="min-w-0 flex-1 rounded-lg border border-white/10 bg-[#0b1220] px-3 py-2.5 text-sm text-slate-200 outline-none focus:border-indigo-400/60"
              />
              <button
                type="button"
                onClick={() => void handleShareWithUser()}
                disabled={!recipientEmail.trim() || isSharingDirectly}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-500 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-400 disabled:opacity-50"
              >
                {isSharingDirectly ? <LoaderCircle size={16} className="animate-spin" /> : <Share2 size={16} />}
                Share with user
              </button>
            </div>
            {directShares.length > 0 && (
              <div className="mt-3 space-y-2">
                {directShares.map((share) => (
                  <div key={share.id} className="flex items-center gap-3 rounded-xl border border-white/[0.07] bg-[#0b1220] px-3 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-medium text-slate-200">{share.recipient_name}</p>
                      <p className="truncate text-[11px] text-slate-500">{share.recipient_email} · {share.revoked_at ? "Access revoked" : "Can view and download"}</p>
                    </div>
                    {!share.revoked_at && (
                      <button
                        type="button"
                        onClick={() => void handleRevokeDirectShare(share)}
                        disabled={revokingId === share.id}
                        className="shrink-0 rounded-lg px-2.5 py-2 text-xs font-medium text-rose-300 hover:bg-rose-400/10 disabled:opacity-50"
                      >
                        {revokingId === share.id ? "Revoking…" : "Revoke"}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="border-t border-white/[0.07] pt-5">
            <label htmlFor="share-expiry" className="mb-2 block text-xs font-medium text-slate-300">Link expiration <span className="font-normal text-slate-500">(optional)</span></label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input id="share-expiry" type="datetime-local" value={expiresAt} onChange={(event) => setExpiresAt(event.target.value)} className="min-w-0 flex-1 rounded-lg border border-white/10 bg-[#0b1220] px-3 py-2.5 text-sm text-slate-200 outline-none focus:border-indigo-400/60" />
              <button type="button" onClick={() => void handleCreate()} disabled={isCreating} className="inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-500 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-400 disabled:opacity-60">
                {isCreating ? <LoaderCircle size={16} className="animate-spin" /> : <Link2 size={16} />}
                Create link
              </button>
            </div>
            <p className="mt-2 text-[11px] text-slate-500">Leave empty for a link that stays active until you revoke it.</p>
          </div>

          {createdUrl && (
            <div className="rounded-xl border border-indigo-400/20 bg-indigo-400/[0.06] p-3">
              <p className="mb-2 text-xs font-semibold text-indigo-200">New share link</p>
              <div className="flex gap-2">
                <input readOnly value={createdUrl} aria-label="New share link" onFocus={(event) => event.currentTarget.select()} className="min-w-0 flex-1 rounded-lg border border-white/10 bg-[#0b1220] px-3 py-2 text-xs text-slate-300 outline-none" />
                <button type="button" onClick={() => void handleCopy()} className="inline-flex shrink-0 items-center gap-2 rounded-lg bg-indigo-500 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-400"><Copy size={14} /> Copy</button>
              </div>
            </div>
          )}

          {error && <p role="alert" className="rounded-lg border border-rose-400/20 bg-rose-400/[0.07] px-3 py-2 text-xs text-rose-200">{error}</p>}
          {notice && !error && <p role="status" className="text-xs text-emerald-200">{notice}</p>}

          <div>
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-200">Existing links</h3>
              <span className="text-xs text-slate-500">{shares.length} total</span>
            </div>
            {isLoading ? (
              <div className="flex items-center gap-2 py-5 text-xs text-slate-400"><LoaderCircle size={15} className="animate-spin" /> Loading links…</div>
            ) : shares.length === 0 ? (
              <p className="rounded-xl border border-dashed border-white/10 px-4 py-6 text-center text-xs text-slate-500">No share links created for this file yet.</p>
            ) : (
              <div className="max-h-52 space-y-2 overflow-y-auto">
                {shares.map((share) => (
                  <div key={share.id} className="flex items-center gap-3 rounded-xl border border-white/[0.07] bg-[#0b1220] px-3 py-3">
                    <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${share.revoked_at ? "bg-rose-400/10 text-rose-200" : "bg-emerald-400/10 text-emerald-200"}`}>
                      {share.revoked_at ? <X size={15} /> : <Check size={15} />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-medium text-slate-200">{share.revoked_at ? "Revoked" : "Active link"}</p>
                      <p className="mt-1 text-[11px] text-slate-500">Created {formatDate(share.created_at)} · {share.expires_at ? `Expires ${formatDate(share.expires_at)}` : "No expiry"}</p>
                    </div>
                    {!share.revoked_at && (
                      <button type="button" onClick={() => void handleRevoke(share)} disabled={revokingId === share.id} className="shrink-0 rounded-lg px-2.5 py-2 text-xs font-medium text-rose-300 hover:bg-rose-400/10 disabled:opacity-50">
                        {revokingId === share.id ? "Revoking…" : "Revoke"}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
