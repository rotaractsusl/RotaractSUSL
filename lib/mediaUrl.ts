export const DIRECT_UPLOAD_THRESHOLD_BYTES = 3.5 * 1024 * 1024; // 3.5 MB

/**
 * Resolves a stored media reference into a full URL.
 * - Full URLs (R2, Cloudinary, etc.), relative paths, data/blob URLs are returned as-is.
 * - Legacy Cloudinary public_ids (e.g. MonthlyStars entries) are mapped to Cloudinary URLs.
 */
export function resolveMediaUrl(value?: string | null): string {
  if (!value) return "";
  const trimmed = String(value).trim();
  if (!trimmed) return "";

  if (
    trimmed.startsWith("http://") ||
    trimmed.startsWith("https://") ||
    trimmed.startsWith("/") ||
    trimmed.startsWith("data:") ||
    trimmed.startsWith("blob:")
  ) {
    return trimmed;
  }

  const cloudName = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME || "dvqoiqzxe";
  return `https://res.cloudinary.com/${cloudName}/image/upload/${trimmed}`;
}

/**
 * Uploads a File or Blob to Cloudflare R2.
 * - Files <= 3.5 MB go through POST /api/upload (zero CORS setup required).
 * - Files > 3.5 MB use a presigned PUT URL via POST /api/upload/presign
 *   to bypass Vercel's 4.5 MB serverless request body limit.
 */
export async function uploadFileToR2(
  file: File | Blob,
  options?: { folder?: string; fileName?: string }
): Promise<{ url: string; key: string }> {
  const folder = options?.folder || "Projects/General";
  const resolvedFileName =
    options?.fileName || (file instanceof File && file.name ? file.name : "upload.jpg");

  if (file.size <= DIRECT_UPLOAD_THRESHOLD_BYTES) {
    const formData = new FormData();
    formData.append("file", file, resolvedFileName);
    formData.append("folder", folder);

    const res = await fetch("/api/upload", {
      method: "POST",
      body: formData,
    });

    const data = await res.json().catch(() => ({}));
    const url = data.url || data.secure_url;
    if (!res.ok || !url) {
      throw new Error(data.error || data.details || "Upload failed");
    }

    return {
      url,
      key: data.key || data.public_id || "",
    };
  }

  // Presigned direct PUT to R2 for larger files
  const presignRes = await fetch("/api/upload/presign", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      fileName: resolvedFileName,
      contentType: file.type || "",
      folder,
      fileSize: file.size,
    }),
  });

  const presignData = await presignRes.json().catch(() => ({}));
  if (!presignRes.ok || !presignData.uploadUrl) {
    throw new Error(presignData.error || presignData.details || "Failed to initialize upload");
  }

  const putRes = await fetch(presignData.uploadUrl, {
    method: "PUT",
    headers: {
      "Content-Type": presignData.contentType,
    },
    body: file,
  });

  if (!putRes.ok) {
    throw new Error(`Direct upload to R2 failed (HTTP ${putRes.status})`);
  }

  return {
    url: presignData.url,
    key: presignData.key,
  };
}
