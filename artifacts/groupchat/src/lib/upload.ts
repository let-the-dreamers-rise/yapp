const BASE = (import.meta.env.BASE_URL || "/").replace(/\/$/, "");

export async function requestUploadUrl(file: File): Promise<{ uploadURL: string; objectPath: string }> {
  const res = await fetch(`${BASE}/api/storage/uploads/request-url`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ name: file.name, size: file.size, contentType: file.type }),
  });
  if (!res.ok) throw new Error("Failed to request upload URL");
  return res.json();
}

export async function uploadFile(file: File): Promise<string> {
  if (file.size > 8 * 1024 * 1024) throw new Error("File too large (max 8 MB)");
  const { uploadURL, objectPath } = await requestUploadUrl(file);
  const put = await fetch(uploadURL, {
    method: "PUT",
    headers: { "Content-Type": file.type },
    body: file,
  });
  if (!put.ok) throw new Error("Upload failed");
  return objectPathToUrl(objectPath) || objectPath;
}

export function objectPathToUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  if (/^https?:/i.test(path)) return path;
  if (path.startsWith("/objects/")) return `${BASE}/api/storage${path}`;
  if (path.startsWith("/api/storage/")) return path;
  return path;
}
