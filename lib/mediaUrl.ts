export const DIRECT_UPLOAD_THRESHOLD_BYTES = 3.5 * 1024 * 1024; // 3.5 MB

/**
 * Resolves a stored media reference into a full URL.
 * - Full URLs (R2, etc.), relative paths, data/blob URLs are returned as-is.
 * - Bare object keys are resolved against the public Cloudflare R2 base URL.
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

  const r2Base = (
    process.env.NEXT_PUBLIC_R2_PUBLIC_URL || "https://media.rotaractsusl.org"
  ).replace(/\/+$/, "");
  return `${r2Base}/${trimmed.replace(/^\/+/, "")}`;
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

/**
 * Deletes one or more Cloudflare R2 media objects via the authenticated admin endpoint.
 * Silently skips non-R2 URLs and never throws so Firestore deletes remain resilient.
 */
export async function deleteR2Media(
  urlsOrKeys: Array<string | null | undefined>,
  options?: { allowedPrefixes?: string[] }
): Promise<{ deletedCount: number; failedCount: number }> {
  const candidates = Array.from(
    new Set(
      (urlsOrKeys || [])
        .filter((u): u is string => typeof u === "string" && u.trim().length > 0)
        .map((u) => u.trim())
    )
  );
  if (candidates.length === 0) {
    return { deletedCount: 0, failedCount: 0 };
  }

  try {
    const { auth } = await import("@/lib/firebase");
    const token = await auth.currentUser?.getIdToken();
    if (!token) {
      console.warn("Skipping R2 cleanup: no signed-in Firebase user token available.");
      return { deletedCount: 0, failedCount: 0 };
    }

    let deletedCount = 0;
    let failedCount = 0;

    // Send in batches of 400 to stay well under the API's 500-item per-request cap
    for (let i = 0; i < candidates.length; i += 400) {
      const chunk = candidates.slice(i, i + 400);
      const res = await fetch("/api/admin/delete-media", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          urls: chunk,
          ...(options?.allowedPrefixes ? { allowedPrefixes: options.allowedPrefixes } : {}),
        }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        console.warn("R2 media cleanup request failed:", res.status, errData?.error || "");
        failedCount += chunk.length;
        continue;
      }
      const data = await res.json().catch(() => ({}));
      deletedCount += Number(data?.deletedCount || 0);
      failedCount += Number(data?.failedCount || 0);
    }

    return { deletedCount, failedCount };
  } catch (err) {
    console.warn("R2 media cleanup failed:", err);
    return { deletedCount: 0, failedCount: candidates.length };
  }
}
