/**
 * Client-side PDF to high-resolution page image converter using PDF.js.
 * Works with local File objects, ArrayBuffers, or remote PDF URLs.
 */

let pdfjsLibPromise = null;

async function getPdfJs() {
    if (typeof window === "undefined") {
        throw new Error("PDF rendering can only run in the browser");
    }
    if (!pdfjsLibPromise) {
        pdfjsLibPromise = import("pdfjs-dist").then((mod) => {
            const pdfjs = mod.default || mod;
            if (pdfjs.GlobalWorkerOptions) {
                pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
            }
            return pdfjs;
        });
    }
    return pdfjsLibPromise;
}

/**
 * Checks if a byte array contains the "%PDF-" magic signature within the first 1024 bytes.
 */
function hasPdfSignature(uint8Array) {
    if (!uint8Array || uint8Array.length < 5) return false;
    const limit = Math.min(uint8Array.length - 5, 1024);
    for (let i = 0; i <= limit; i++) {
        if (
            uint8Array[i] === 0x25 && // %
            uint8Array[i + 1] === 0x50 && // P
            uint8Array[i + 2] === 0x44 && // D
            uint8Array[i + 3] === 0x46 && // F
            uint8Array[i + 4] === 0x2d // -
        ) {
            return true;
        }
    }
    return false;
}

/**
 * Returns false for known non-PDF HTML viewer URLs (e.g. old FlipHTML5 or AnyFlip links)
 * so they are never passed to PDF.js as binary PDFs.
 */
export function isValidPdfUrlCandidate(url) {
    if (!url || typeof url !== "string") return false;
    const lower = url.trim().toLowerCase();
    if (!lower.startsWith("http://") && !lower.startsWith("https://")) return false;
    if (
        lower.includes("fliphtml5.com") ||
        lower.includes("anyflip.com") ||
        lower.includes("issuu.com") ||
        lower.includes("pubhtml5.com") ||
        lower.includes("heyzine.com")
    ) {
        return false;
    }
    return true;
}

import { getPreferredImageFormat, compressImageToWebP } from "./imageCompression";

export { getPreferredImageFormat, compressImageToWebP };

/**
 * Converts a Data URL (e.g. image/webp or image/jpeg) into a Blob for uploading to Cloudflare R2.
 */
export function dataUrlToBlob(dataUrl) {
    const parts = dataUrl.split(",");
    const mimeMatch = parts[0].match(/:(.*?);/);
    const mime = mimeMatch ? mimeMatch[1] : "image/webp";
    const binary = atob(parts[1]);
    const len = binary.length;
    const u8arr = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
        u8arr[i] = binary.charCodeAt(i);
    }
    return new Blob([u8arr], { type: mime });
}

/**
 * Renders a PDF (from a File, ArrayBuffer, or URL string) into an array of page image Data URLs.
 *
 * @param {File|ArrayBuffer|string} source - PDF file, buffer, or URL
 * @param {Object} options
 * @param {number} [options.maxHeight=1650] - Target max height in pixels for crisp reading
 * @param {number} [options.quality=0.85] - Output WebP/JPEG quality (0 to 1)
 * @param {"webp"|"jpeg"} [options.format="webp"] - Preferred output format (auto-falls back to JPEG)
 * @param {(info: { current: number, total: number, percent: number, pageDataUrl?: string, aspectRatio?: number }) => void} [options.onProgress]
 * @returns {Promise<{ pages: string[], pageCount: number, aspectRatio: number, mimeType: string, extension: string }>}
 */
export async function convertPdfToImages(source, options = {}) {
    const {
        maxHeight = 1650,
        quality = 0.85,
        format = "webp",
        onProgress,
    } = options;

    const pdfjs = await getPdfJs();
    let pdfUint8Array = null;

    if (source instanceof File || source instanceof Blob) {
        const arrayBuffer = await source.arrayBuffer();
        pdfUint8Array = new Uint8Array(arrayBuffer);
    } else if (source instanceof ArrayBuffer) {
        pdfUint8Array = new Uint8Array(source);
    } else if (ArrayBuffer.isView(source)) {
        pdfUint8Array = new Uint8Array(source.buffer, source.byteOffset, source.byteLength);
    } else if (typeof source === "string") {
        if (!isValidPdfUrlCandidate(source)) {
            throw new Error(
                "This URL is an external web page rather than a PDF file. Please upload a PDF file in the Admin panel."
            );
        }

        const proxyUrl = `/api/magazine-pdf?url=${encodeURIComponent(source.trim())}`;
        const response = await fetch(proxyUrl);

        if (!response.ok) {
            let errorMessage = `Failed to load PDF (HTTP ${response.status})`;
            try {
                const errJson = await response.json();
                if (errJson?.error) errorMessage = errJson.error;
            } catch {
                // Ignore JSON parse error
            }
            throw new Error(errorMessage);
        }

        const arrayBuffer = await response.arrayBuffer();
        pdfUint8Array = new Uint8Array(arrayBuffer);
    } else {
        throw new Error("Unsupported PDF source provided");
    }

    // Validate "%PDF-" header before invoking PDF.js so InvalidPDFException is never thrown
    if (!hasPdfSignature(pdfUint8Array)) {
        throw new Error(
            "The selected file or link is not a valid PDF document. Please provide a valid .pdf file."
        );
    }

    const loadingTask = pdfjs.getDocument({
        data: pdfUint8Array,
        cMapUrl: "https://unpkg.com/pdfjs-dist@6.5.438/cmaps/",
        cMapPacked: true,
        verbosity: 0,
    });

    const pdfDoc = await loadingTask.promise;
    const resolvedFormat =
        format === "jpeg"
            ? { mimeType: "image/jpeg", extension: "jpg" }
            : getPreferredImageFormat();
    return await renderLoadedPdfDocument(pdfDoc, {
        maxHeight,
        quality,
        mimeType: resolvedFormat.mimeType,
        extension: resolvedFormat.extension,
        onProgress,
    });
}

async function renderLoadedPdfDocument(
    pdfDoc,
    { maxHeight, quality, mimeType, extension, onProgress }
) {
    const totalPages = pdfDoc.numPages;
    const pages = [];
    let detectedAspectRatio = 1 / 1.4142;

    for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
        const page = await pdfDoc.getPage(pageNum);
        const unscaledViewport = page.getViewport({ scale: 1 });

        if (pageNum === 1 && unscaledViewport.width && unscaledViewport.height) {
            detectedAspectRatio = Number((unscaledViewport.width / unscaledViewport.height).toFixed(4));
        }

        const desiredScale = Math.min(2.4, Math.max(1.4, maxHeight / unscaledViewport.height));
        const viewport = page.getViewport({ scale: desiredScale });

        const canvas = document.createElement("canvas");
        const ctx = canvas.getContext("2d", { alpha: false });
        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);

        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        await page.render({
            canvasContext: ctx,
            viewport,
        }).promise;

        const dataUrl = canvas.toDataURL(mimeType, quality);
        pages.push(dataUrl);

        canvas.width = 1;
        canvas.height = 1;

        if (onProgress) {
            onProgress({
                current: pageNum,
                total: totalPages,
                percent: Math.round((pageNum / totalPages) * 100),
                pageDataUrl: dataUrl,
                aspectRatio: detectedAspectRatio,
            });
        }
    }

    return {
        pages,
        pageCount: totalPages,
        aspectRatio: detectedAspectRatio,
        mimeType,
        extension,
    };
}
