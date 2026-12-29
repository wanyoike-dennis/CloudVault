import api from "./api";

export interface StoredFile {
  id: string;
  folder_id: string | null;
  original_name: string;
  mime_type: string | null;
  size_bytes: number;
  checksum: string | null;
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
