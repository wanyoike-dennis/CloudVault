import api from "./api";

export interface StoredFile {
  id: string;
  folder_id: string | null;
  original_name: string;
  mime_type: string | null;
  size_bytes: number;
  checksum: string | null;
  current_version: number;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Folder {
  id: string;
  parent_id: string | null;
  name: string;
  created_at: string;
  updated_at: string;
}

export interface StorageUsage {
  used_bytes: number;
  file_count: number;
}

export async function listFiles(folderId: string | null): Promise<StoredFile[]> {
  const response = await api.get<StoredFile[]>("/files", {
    params: folderId ? { folder_id: folderId } : undefined,
  });
  return response.data;
}

export async function listFolders(parentId: string | null): Promise<Folder[]> {
  const response = await api.get<Folder[]>("/folders", {
    params: parentId ? { parent_id: parentId } : undefined,
  });
  return response.data;
}

export async function listRecycleBin(): Promise<StoredFile[]> {
  const response = await api.get<StoredFile[]>("/files/recycle-bin");
  return response.data;
}

export async function createFolder(name: string, parentId: string | null): Promise<Folder> {
  const response = await api.post<Folder>("/folders", {
    name,
    parent_id: parentId,
  });
  return response.data;
}

export async function uploadFile(file: File, folderId: string | null): Promise<StoredFile> {
  const formData = new FormData();
  formData.append("file", file);

  const response = await api.post<StoredFile>("/files/upload", formData, {
    params: folderId ? { folder_id: folderId } : undefined,
    headers: { "Content-Type": "multipart/form-data" },
  });
  return response.data;
}

export async function downloadFile(fileId: string): Promise<Blob> {
  const response = await api.get<Blob>(`/files/${fileId}/download`, {
    responseType: "blob",
  });
  return response.data;
}

export async function moveFileToRecycleBin(fileId: string): Promise<void> {
  await api.delete(`/files/${fileId}`);
}

export async function restoreFile(fileId: string): Promise<StoredFile> {
  const response = await api.post<StoredFile>(`/files/${fileId}/restore`);
  return response.data;
}

export async function permanentlyDeleteFile(fileId: string): Promise<void> {
  await api.delete(`/files/${fileId}/permanent`);
}

export async function getStorageUsage(): Promise<StorageUsage> {
  const response = await api.get<StorageUsage>("/storage/usage");
  return response.data;
}


export interface FileShare {
  id: string;
  file_id: string;
  permission: "view";
  expires_at: string | null;
  revoked_at: string | null;
  created_at: string;
}

export interface CreatedFileShare extends FileShare {
  share_url: string;
}

export interface SharedFile {
  original_name: string;
  mime_type: string | null;
  size_bytes: number;
  created_at: string;
  download_url: string;
}

export async function createFileShare(
  fileId: string,
  expiresAt: string | null,
): Promise<CreatedFileShare> {
  const response = await api.post<CreatedFileShare>(`/files/${fileId}/shares`,
    expiresAt ? { expires_at: expiresAt } : {},
  );
  return response.data;
}

export async function listFileShares(fileId: string): Promise<FileShare[]> {
  const response = await api.get<FileShare[]>(`/files/${fileId}/shares`);
  return response.data;
}

export async function revokeFileShare(fileId: string, shareId: string): Promise<FileShare> {
  const response = await api.delete<FileShare>(`/files/${fileId}/shares/${shareId}`);
  return response.data;
}

export async function getSharedFile(token: string): Promise<SharedFile> {
  const response = await api.get<SharedFile>(`/shares/${encodeURIComponent(token)}`);
  return response.data;
}

export async function downloadSharedFile(token: string): Promise<Blob> {
  const response = await api.get<Blob>(`/shares/${encodeURIComponent(token)}/download`, {
    responseType: "blob",
  });
  return response.data;
}


export interface FileVersion {
  id: string;
  file_id: string;
  version_number: number;
  mime_type: string | null;
  size_bytes: number;
  checksum: string | null;
  created_by: string;
  created_at: string;
}

export async function listFileVersions(fileId: string): Promise<FileVersion[]> {
  const response = await api.get<FileVersion[]>(`/files/${fileId}/versions`);
  return response.data;
}

export async function uploadFileVersion(fileId: string, file: File): Promise<FileVersion> {
  const formData = new FormData();
  formData.append("file", file);
  const response = await api.post<FileVersion>(`/files/${fileId}/versions`, formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });
  return response.data;
}

export async function downloadFileVersion(fileId: string, versionId: string): Promise<Blob> {
  const response = await api.get<Blob>(`/files/${fileId}/versions/${versionId}/download`, {
    responseType: "blob",
  });
  return response.data;
}

export async function restoreFileVersion(fileId: string, versionId: string): Promise<FileVersion> {
  const response = await api.post<FileVersion>(
    `/files/${fileId}/versions/${versionId}/restore`,
  );
  return response.data;
}

export interface WorkspaceSearchResults {
  files: StoredFile[];
  folders: Folder[];
}

export async function searchWorkspace(query: string): Promise<WorkspaceSearchResults> {
  const response = await api.get<WorkspaceSearchResults>("/files/search", {
    params: { q: query },
  });
  return response.data;
}

export async function listRecentFiles(limit = 50): Promise<StoredFile[]> {
  const response = await api.get<StoredFile[]>("/files/recent", { params: { limit } });
  return response.data;
}

export async function listStarredFiles(): Promise<StoredFile[]> {
  const response = await api.get<StoredFile[]>("/starred");
  return response.data;
}

export async function starFile(fileId: string): Promise<StoredFile> {
  const response = await api.post<StoredFile>(`/starred/${fileId}`);
  return response.data;
}

export async function unstarFile(fileId: string): Promise<void> {
  await api.delete(`/starred/${fileId}`);
}

export interface DirectFileShare {
  id: string;
  file_id: string;
  recipient_email: string;
  recipient_name: string;
  created_at: string;
  revoked_at: string | null;
}

export interface SharedWithMeFile {
  share_id: string;
  file_id: string;
  original_name: string;
  mime_type: string | null;
  size_bytes: number;
  current_version: number;
  shared_at: string;
  owner_email: string;
  owner_name: string;
}

export async function shareFileWithUser(fileId: string, email: string): Promise<DirectFileShare> {
  const response = await api.post<DirectFileShare>(`/files/${fileId}/recipients`, { email });
  return response.data;
}

export async function listDirectFileShares(fileId: string): Promise<DirectFileShare[]> {
  const response = await api.get<DirectFileShare[]>(`/files/${fileId}/recipients`);
  return response.data;
}

export async function revokeDirectFileShare(fileId: string, shareId: string): Promise<void> {
  await api.delete(`/files/${fileId}/recipients/${shareId}`);
}

export async function listSharedWithMe(): Promise<SharedWithMeFile[]> {
  const response = await api.get<SharedWithMeFile[]>("/shared-with-me");
  return response.data;
}

export async function downloadSharedWithMe(shareId: string): Promise<Blob> {
  const response = await api.get<Blob>(`/shared-with-me/${shareId}/download`, {
    responseType: "blob",
  });
  return response.data;
}


export async function listAllFolders(): Promise<Folder[]> {
  const folders: Folder[] = [];
  const visit = async (parentId: string | null): Promise<void> => {
    const children = await listFolders(parentId);
    folders.push(...children);
    await Promise.all(children.map((folder) => visit(folder.id)));
  };
  await visit(null);
  return folders;
}

export async function bulkMoveFiles(
  fileIds: string[],
  destinationFolderId: string | null,
  folderIds: string[] = [],
): Promise<void> {
  await api.post("/files/bulk/move", {
    file_ids: fileIds,
    folder_ids: folderIds,
    destination_folder_id: destinationFolderId,
  });
}

export async function bulkDeleteFiles(fileIds: string[]): Promise<void> {
  await api.post("/files/bulk/delete", { file_ids: fileIds });
}

export async function bulkRestoreFiles(fileIds: string[]): Promise<void> {
  await api.post("/files/bulk/restore", { file_ids: fileIds });
}

export async function bulkPermanentlyDeleteFiles(fileIds: string[]): Promise<void> {
  await api.post("/files/bulk/permanent", { file_ids: fileIds });
}

export async function downloadFilesArchive(fileIds: string[]): Promise<Blob> {
  const response = await api.post<Blob>(
    "/files/bulk/download",
    { file_ids: fileIds },
    { responseType: "blob" },
  );
  return response.data;
}
