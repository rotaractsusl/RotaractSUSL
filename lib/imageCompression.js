/**
 * Client-side image compression helper (WebP with automatic JPEG fallback).
 * Preserves SVG and GIF files untouched so vector graphics and animations stay intact.
 */

let cachedPreferredImageFormat = null;

/**
 * Detects whether the browser canvas supports encoding WebP (falls back to JPEG).
 */
export function getPreferredImageFormat() {
    if (cachedPreferredImageFormat) return cachedPreferredImageFormat;
    if (typeof document !== "undefined") {
        try {
            const testCanvas = document.createElement("canvas");
            testCanvas.width = 1;
            testCanvas.height = 1;
            if (testCanvas.toDataURL("image/webp").startsWith("data:image/webp")) {
                cachedPreferredImageFormat = { mimeType: "image/webp", extension: "webp" };
                return cachedPreferredImageFormat;
            }
        } catch {
            // Fall through to JPEG
        }
    }
    cachedPreferredImageFormat = { mimeType: "image/jpeg", extension: "jpg" };
    return cachedPreferredImageFormat;
}

function replaceExtension(fileName, newExt) {
    if (!fileName || typeof fileName !== "string") {
        return `image.${newExt}`;
    }
    const base = fileName.replace(/\.[^/.]+$/, "").trim() || "image";
    return `${base}.${newExt}`;
}

/**
 * Resizes and compresses an image File/Blob to WebP (with JPEG fallback) on the client.
 * Safely falls back to the original file for SVG/GIF or if decoding/encoding fails.
 *
 * @param {File|Blob} fileOrBlob
 * @param {{ maxWidth?: number, maxHeight?: number, quality?: number }} [options]
 * @returns {Promise<{ blob: File|Blob, mimeType: string, extension: string, fileName: string }>}
 */
export async function compressImageToWebP(fileOrBlob, options = {}) {
    const { maxWidth = 1920, maxHeight = 1920, quality = 0.84 } = options;
    const origName = typeof fileOrBlob?.name === "string" ? fileOrBlob.name : "";
    const origType = (fileOrBlob?.type || "").toLowerCase();
    const fallbackExt =
        origType === "image/png"
            ? "png"
            : origType === "image/webp"
            ? "webp"
            : origType === "image/gif"
            ? "gif"
            : origType === "image/svg+xml"
            ? "svg"
            : "jpg";

    const unchanged = () => ({
        blob: fileOrBlob,
        mimeType: origType || "image/jpeg",
        extension: fallbackExt,
        fileName: origName || `upload.${fallbackExt}`,
    });

    if (
        typeof window === "undefined" ||
        typeof document === "undefined" ||
        !fileOrBlob ||
        origType === "image/svg+xml" ||
        origType === "image/gif"
    ) {
        return unchanged();
    }

    const { mimeType, extension } = getPreferredImageFormat();
    const objectUrl = URL.createObjectURL(fileOrBlob);

    try {
        const img = await new Promise((resolve, reject) => {
            const el = new window.Image();
            el.onload = () => resolve(el);
            el.onerror = () => reject(new Error("Failed to decode image"));
            el.src = objectUrl;
        });

        const srcW = img.naturalWidth || img.width;
        const srcH = img.naturalHeight || img.height;
        if (!srcW || !srcH) {
            return unchanged();
        }

        const widthRatio = srcW > maxWidth ? maxWidth / srcW : 1;
        const heightRatio = srcH > maxHeight ? maxHeight / srcH : 1;
        const scale = Math.min(widthRatio, heightRatio, 1);

        // If already a compact WebP within target dimensions, skip re-encoding
        if (origType === "image/webp" && scale === 1 && fileOrBlob.size <= 450 * 1024) {
            return unchanged();
        }

        const targetW = Math.max(1, Math.round(srcW * scale));
        const targetH = Math.max(1, Math.round(srcH * scale));

        const canvas = document.createElement("canvas");
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext("2d", { alpha: mimeType === "image/webp" });
        if (!ctx) {
            return unchanged();
        }

        if (mimeType !== "image/webp") {
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(0, 0, targetW, targetH);
        }
        ctx.drawImage(img, 0, 0, targetW, targetH);

        const encodedBlob = await new Promise((resolve) =>
            canvas.toBlob((b) => resolve(b), mimeType, quality)
        );

        canvas.width = 1;
        canvas.height = 1;

        if (!encodedBlob) {
            return unchanged();
        }

        // If the original was already the same format and smaller, keep original
        if (scale === 1 && origType === encodedBlob.type && encodedBlob.size >= fileOrBlob.size) {
            return unchanged();
        }

        return {
            blob: encodedBlob,
            mimeType: encodedBlob.type || mimeType,
            extension,
            fileName: replaceExtension(origName, extension),
        };
    } catch {
        return unchanged();
    } finally {
        URL.revokeObjectURL(objectUrl);
    }
}
