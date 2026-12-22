import crypto from "crypto";
import {
  S3Client,
  PutObjectCommand,
  ListObjectsV2Command,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

export const MAX_UPLOAD_BYTES = 15 * 1024 * 1024; // 15 MB
export const MAX_PDF_UPLOAD_BYTES = 100 * 1024 * 1024; // 100 MB

export function getMaxUploadBytes(contentType: string): number {
  return contentType === "application/pdf" ? MAX_PDF_UPLOAD_BYTES : MAX_UPLOAD_BYTES;
}

export const ALLOWED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/avif",
  "image/svg+xml",
  "application/pdf",
]);

const EXTENSION_TO_MIME: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  avif: "image/avif",
  svg: "image/svg+xml",
  pdf: "application/pdf",
};

const MIME_TO_EXTENSION: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
  "image/svg+xml": "svg",
  "application/pdf": "pdf",
};

const ALLOWED_ROOT_FOLDERS: Record<string, string> = {
  projects: "Projects",
  magazines: "Magazines",
  monthlystars: "MonthlyStars",
  occalls: "OCCalls",
  profiles: "Profiles",
  donations: "Donations",
  gallery: "Gallery",
  leaderboard: "Leaderboard",
  hero: "Hero",
};

const IMAGE_EXTENSIONS = /\.(jpe?g|png|webp|gif|avif|svg)$/i;

export class R2ValidationError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = "R2ValidationError";
    this.status = status;
  }
}

export class R2ConfigError extends Error {
  status: number;
  constructor(message: string) {
    super(message);
    this.name = "R2ConfigError";
    this.status = 503;
  }
}

export interface R2Config {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucketName: string;
  publicUrl: string;
}

export function getR2Config(): R2Config {
  const accountId = process.env.R2_ACCOUNT_ID?.trim() || "";
  const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim() || "";
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim() || "";
  const bucketName = process.env.R2_BUCKET_NAME?.trim() || "";
  const rawPublicUrl =
    (process.env.R2_PUBLIC_URL || process.env.NEXT_PUBLIC_R2_PUBLIC_URL)?.trim() || "";
  const publicUrl = rawPublicUrl.replace(/\/+$/, "");

  const missing: string[] = [];
  if (!accountId) missing.push("R2_ACCOUNT_ID");
  if (!accessKeyId) missing.push("R2_ACCESS_KEY_ID");
  if (!secretAccessKey) missing.push("R2_SECRET_ACCESS_KEY");
  if (!bucketName) missing.push("R2_BUCKET_NAME");
  if (!publicUrl) missing.push("R2_PUBLIC_URL");

  if (missing.length > 0) {
    throw new R2ConfigError(
      `Cloudflare R2 is not configured. Missing environment variables: ${missing.join(", ")}`
    );
  }

  return {
    accountId,
    accessKeyId,
    secretAccessKey,
    bucketName,
    publicUrl,
  };
}

export function isR2Configured(): boolean {
  try {
    getR2Config();
    return true;
  } catch {
    return false;
  }
}

let cachedClient: S3Client | null = null;
let cachedClientKey = "";

export function getR2Client(): S3Client {
  const config = getR2Config();
  const key = `${config.accountId}:${config.accessKeyId}:${config.secretAccessKey}`;

  if (cachedClient && cachedClientKey === key) {
    return cachedClient;
  }

  cachedClient = new S3Client({
    region: "auto",
    endpoint: `https://${config.accountId}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
  });
  cachedClientKey = key;

  return cachedClient;
}

export function resolveContentType(fileName?: string, providedType?: string): string {
  const normalizedProvided = (providedType || "").split(";")[0].trim().toLowerCase();

  if (normalizedProvided && normalizedProvided !== "application/octet-stream") {
    if (ALLOWED_MIME_TYPES.has(normalizedProvided)) {
      return normalizedProvided;
    }
    throw new R2ValidationError(`Unsupported file type: ${normalizedProvided}`, 400);
  }

  const ext = fileName?.split(".").pop()?.trim().toLowerCase() || "";
  const inferred = EXTENSION_TO_MIME[ext];
  if (inferred && ALLOWED_MIME_TYPES.has(inferred)) {
    return inferred;
  }

  throw new R2ValidationError(
    `Unsupported file type${fileName ? ` for "${fileName}"` : ""}. Allowed: JPEG, PNG, WebP, GIF, AVIF, SVG, PDF.`,
    400
  );
}

export function sanitizeFolder(folder?: string): string {
  const raw = (folder || "Projects/General").replace(/\\/g, "/");
  const segments = raw
    .split("/")
    .map((seg) => seg.trim())
    .filter((seg) => seg.length > 0 && seg !== "." && seg !== "..")
    .map((seg) => seg.replace(/[^a-zA-Z0-9_-]/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, ""))
    .filter((seg) => seg.length > 0);

  if (segments.length === 0) {
    return "Projects/General";
  }

  const canonicalRoot = ALLOWED_ROOT_FOLDERS[segments[0].toLowerCase()];
  if (!canonicalRoot) {
    throw new R2ValidationError(
      `Invalid upload folder "${segments[0]}". Allowed folders: ${Object.values(ALLOWED_ROOT_FOLDERS).join(", ")}`,
      400
    );
  }

  segments[0] = canonicalRoot;
  return segments.join("/");
}

export function buildObjectKey(
  folder: string,
  originalFileName?: string,
  contentType?: string
): string {
  const safeFolder = sanitizeFolder(folder);
  const resolvedMime = resolveContentType(originalFileName, contentType);
  const ext = MIME_TO_EXTENSION[resolvedMime] || "bin";

  const rawBase = (originalFileName || "")
    .replace(/\\/g, "/")
    .split("/")
    .pop()
    ?.replace(/\.[^/.]+$/, "")
    .trim()
    .toLowerCase();

  const safeBase =
    rawBase && rawBase !== "blob" && rawBase !== "upload"
      ? rawBase
          .replace(/[^a-z0-9_-]/g, "-")
          .replace(/-+/g, "-")
          .replace(/^-|-$/g, "")
          .slice(0, 60)
      : "";

  const uniquePart = `${Date.now()}-${crypto.randomBytes(6).toString("hex")}`;
  const filePart = safeBase ? `${uniquePart}-${safeBase}.${ext}` : `${uniquePart}.${ext}`;

  return `${safeFolder}/${filePart}`;
}

export function getPublicUrl(key: string): string {
  const { publicUrl } = getR2Config();
  const encodedKey = key
    .split("/")
    .filter(Boolean)
    .map(encodeURIComponent)
    .join("/");
  return `${publicUrl}/${encodedKey}`;
}

export async function uploadBufferToR2({
  buffer,
  contentType,
  folder,
  fileName,
}: {
  buffer: Buffer;
  contentType?: string;
  folder?: string;
  fileName?: string;
}): Promise<{ url: string; key: string; contentType: string }> {
  if (!buffer || buffer.byteLength === 0) {
    throw new R2ValidationError("File is empty.", 400);
  }

  const config = getR2Config();
  const resolvedContentType = resolveContentType(fileName, contentType);
  const maxBytes = getMaxUploadBytes(resolvedContentType);
  if (buffer.byteLength > maxBytes) {
    throw new R2ValidationError(
      `File exceeds the maximum allowed size of ${Math.round(maxBytes / (1024 * 1024))} MB.`,
      413
    );
  }
  const key = buildObjectKey(folder || "Projects/General", fileName, resolvedContentType);
  const client = getR2Client();

  await client.send(
    new PutObjectCommand({
      Bucket: config.bucketName,
      Key: key,
      Body: buffer,
      ContentType: resolvedContentType,
      CacheControl: "public, max-age=31536000, immutable",
    })
  );

  return {
    url: getPublicUrl(key),
    key,
    contentType: resolvedContentType,
  };
}

export async function createPresignedUploadUrl({
  contentType,
  folder,
  fileName,
  fileSize,
  expiresIn = 300,
}: {
  contentType?: string;
  folder?: string;
  fileName?: string;
  fileSize?: number;
  expiresIn?: number;
}): Promise<{ uploadUrl: string; url: string; key: string; contentType: string }> {
  const config = getR2Config();
  const resolvedContentType = resolveContentType(fileName, contentType);
  const maxBytes = getMaxUploadBytes(resolvedContentType);
  if (typeof fileSize === "number" && fileSize > maxBytes) {
    throw new R2ValidationError(
      `File exceeds the maximum allowed size of ${Math.round(maxBytes / (1024 * 1024))} MB.`,
      413
    );
  }
  const key = buildObjectKey(folder || "Projects/General", fileName, resolvedContentType);
  const client = getR2Client();

  const command = new PutObjectCommand({
    Bucket: config.bucketName,
    Key: key,
    ContentType: resolvedContentType,
    CacheControl: "public, max-age=31536000, immutable",
  });

  const effectiveExpiresIn =
    resolvedContentType === "application/pdf" ? Math.max(expiresIn, 900) : expiresIn;
  const uploadUrl = await getSignedUrl(client, command, { expiresIn: effectiveExpiresIn });

  return {
    uploadUrl,
    url: getPublicUrl(key),
    key,
    contentType: resolvedContentType,
  };
}

export interface R2GalleryImage {
  url: string;
  publicId: string;
  key: string;
  size: number;
  lastModified: string | null;
}

export async function listR2Images({
  prefix = "Gallery",
  maxKeys = 500,
}: {
  prefix?: string;
  maxKeys?: number;
} = {}): Promise<R2GalleryImage[]> {
  const config = getR2Config();
  const client = getR2Client();

  const safePrefix = prefix ? `${sanitizeFolder(prefix)}/` : "";
  const cap = Math.max(1, Math.min(Number(maxKeys) || 500, 1000));

  const items: Array<{ key: string; size: number; lastModified: Date | null }> = [];
  let continuationToken: string | undefined;

  do {
    const remaining = cap - items.length;
    const page = await client.send(
      new ListObjectsV2Command({
        Bucket: config.bucketName,
        Prefix: safePrefix,
        MaxKeys: Math.min(Math.max(remaining * 2, 100), 1000),
        ContinuationToken: continuationToken,
      })
    );

    for (const obj of page.Contents || []) {
      const key = obj.Key || "";
      if (!key || !IMAGE_EXTENSIONS.test(key)) continue;
      items.push({
        key,
        size: obj.Size ?? 0,
        lastModified: obj.LastModified ?? null,
      });
    }

    continuationToken = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (continuationToken && items.length < cap);

  items.sort((a, b) => {
    const ta = a.lastModified ? a.lastModified.getTime() : 0;
    const tb = b.lastModified ? b.lastModified.getTime() : 0;
    return tb - ta;
  });

  return items.slice(0, cap).map((item) => ({
    url: getPublicUrl(item.key),
    publicId: item.key,
    key: item.key,
    size: item.size,
    lastModified: item.lastModified ? item.lastModified.toISOString() : null,
  }));
}
