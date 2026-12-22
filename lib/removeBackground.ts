"use client";

export type BgRemovalMode = "white" | "transparent" | "original";

const TARGET_WIDTH = 1150;
const TARGET_HEIGHT = 1235; // Exact 230:247 aspect ratio matching /leadership & / cards

async function extractTransparentCutout(
  file: File,
  onProgress?: (pct: number) => void
): Promise<Blob> {
  const { removeBackground } = await import("@imgly/background-removal");

  return removeBackground(file, {
    model: "isnet_fp16",
    output: {
      format: "image/png",
      quality: 0.92,
    },
    progress: (_key, current, total) => {
      if (onProgress && total > 0) {
        const pct = Math.min(99, Math.max(1, Math.round((current / total) * 100)));
        onProgress(pct);
      }
    },
  });
}

function loadImageFromBlob(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err);
    };
    img.src = url;
  });
}

function detectOpaqueBounds(
  img: HTMLImageElement
): { sx: number; sy: number; sw: number; sh: number } {
  const tempCanvas = document.createElement("canvas");
  tempCanvas.width = img.naturalWidth || img.width;
  tempCanvas.height = img.naturalHeight || img.height;
  const ctx = tempCanvas.getContext("2d");

  if (!ctx || tempCanvas.width === 0 || tempCanvas.height === 0) {
    return { sx: 0, sy: 0, sw: tempCanvas.width || 1, sh: tempCanvas.height || 1 };
  }

  ctx.drawImage(img, 0, 0);
  const { width, height } = tempCanvas;
  const { data } = ctx.getImageData(0, 0, width, height);

  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < height; y++) {
    const rowOffset = y * width * 4;
    for (let x = 0; x < width; x++) {
      const alpha = data[rowOffset + x * 4 + 3];
      if (alpha > 20) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) {
    return { sx: 0, sy: 0, sw: width, sh: height };
  }

  return {
    sx: minX,
    sy: minY,
    sw: maxX - minX + 1,
    sh: maxY - minY + 1,
  };
}

function stripExtension(fileName: string): string {
  const base = (fileName || "member").replace(/\\/g, "/").split("/").pop() || "member";
  return base.replace(/\.[^/.]+$/, "") || "member";
}

async function compositeCutoutToPortrait(
  cutoutBlob: Blob,
  originalFileName: string,
  mode: "white" | "transparent"
): Promise<File> {
  const img = await loadImageFromBlob(cutoutBlob);
  const bounds = detectOpaqueBounds(img);

  const canvas = document.createElement("canvas");
  canvas.width = TARGET_WIDTH;
  canvas.height = TARGET_HEIGHT;
  const ctx = canvas.getContext("2d");

  if (!ctx) {
    throw new Error("Could not initialize canvas context for portrait framing.");
  }

  if (mode === "white") {
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, TARGET_WIDTH, TARGET_HEIGHT);
  } else {
    ctx.clearRect(0, 0, TARGET_WIDTH, TARGET_HEIGHT);
  }

  // Fit subject within 88% width and 88% height (~12% clean headroom above hair),
  // centered horizontally and anchored flush to the bottom edge.
  const maxDrawWidth = TARGET_WIDTH * 0.88;
  const maxDrawHeight = TARGET_HEIGHT * 0.88;
  const scale = Math.min(maxDrawWidth / bounds.sw, maxDrawHeight / bounds.sh);

  const drawW = Math.round(bounds.sw * scale);
  const drawH = Math.round(bounds.sh * scale);
  const drawX = Math.round((TARGET_WIDTH - drawW) / 2);
  const drawY = TARGET_HEIGHT - drawH;

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(
    img,
    bounds.sx,
    bounds.sy,
    bounds.sw,
    bounds.sh,
    drawX,
    drawY,
    drawW,
    drawH
  );

  const mimeType = mode === "white" ? "image/jpeg" : "image/png";
  const ext = mode === "white" ? "jpg" : "png";
  const quality = mode === "white" ? 0.92 : undefined;

  const outputBlob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error("Failed to export processed portrait."));
      },
      mimeType,
      quality
    );
  });

  const cleanBase = stripExtension(originalFileName);
  return new File([outputBlob], `${cleanBase}.${ext}`, { type: mimeType });
}

export async function processLeaderboardPhoto(
  file: File,
  options?: {
    mode?: BgRemovalMode;
    cachedCutoutBlob?: Blob | null;
    onProgress?: (pct: number) => void;
  }
): Promise<{ file: File; cutoutBlob: Blob | null }> {
  const mode: BgRemovalMode = options?.mode || "white";

  if (mode === "original") {
    return {
      file,
      cutoutBlob: options?.cachedCutoutBlob ?? null,
    };
  }

  let cutoutBlob = options?.cachedCutoutBlob ?? null;
  if (!cutoutBlob) {
    cutoutBlob = await extractTransparentCutout(file, options?.onProgress);
    options?.onProgress?.(100);
  }

  const processedFile = await compositeCutoutToPortrait(cutoutBlob, file.name, mode);
  return { file: processedFile, cutoutBlob };
}
