/**
 * Kompres & optimasi foto struk di browser (grayscale kontras ringan, max 1280px, JPEG 0.78)
 * sebelum dikirim ke Gemini AI & Vercel Blob.
 * Ukuran foto HP 4-8 MB turun ke ~100-220 KB dengan teks struk tetap tajam & hemat token.
 */
export interface CompressedImageResult {
  file: File;
  originalSize: number;
  compressedSize: number;
  wasCompressed: boolean;
}

const MAX_DIMENSION = 1280;
const TARGET_SKIP_BYTES = 180 * 1024; // 180 KB
const JPEG_QUALITY = 0.78;

export async function compressReceiptImage(
  file: File
): Promise<CompressedImageResult> {
  const originalSize = file.size;

  if (
    originalSize <= TARGET_SKIP_BYTES &&
    (file.type === "image/jpeg" || file.type === "image/webp")
  ) {
    return {
      file,
      originalSize,
      compressedSize: originalSize,
      wasCompressed: false,
    };
  }

  if (typeof window === "undefined" || typeof document === "undefined") {
    return {
      file,
      originalSize,
      compressedSize: originalSize,
      wasCompressed: false,
    };
  }

  try {
    const img = await loadImageFromFile(file);
    const { width, height } = fitDimensions(
      img.naturalWidth || img.width,
      img.naturalHeight || img.height,
      MAX_DIMENSION
    );

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return {
        file,
        originalSize,
        compressedSize: originalSize,
        wasCompressed: false,
      };
    }

    // White background + light grayscale & contrast boost for sharp receipt OCR
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
    if ("filter" in ctx) {
      ctx.filter = "grayscale(100%) contrast(115%)";
    }
    ctx.drawImage(img, 0, 0, width, height);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY)
    );

    if (!blob || blob.size >= originalSize) {
      return {
        file,
        originalSize,
        compressedSize: originalSize,
        wasCompressed: false,
      };
    }

    const baseName = file.name.replace(/\.[^.]+$/, "") || "struk";
    const compressedFile = new File([blob], `${baseName}.jpg`, {
      type: "image/jpeg",
      lastModified: Date.now(),
    });

    return {
      file: compressedFile,
      originalSize,
      compressedSize: compressedFile.size,
      wasCompressed: true,
    };
  } catch {
    return {
      file,
      originalSize,
      compressedSize: originalSize,
      wasCompressed: false,
    };
  }
}

function fitDimensions(
  srcWidth: number,
  srcHeight: number,
  maxSide: number
): { width: number; height: number } {
  if (srcWidth <= maxSide && srcHeight <= maxSide) {
    return { width: srcWidth, height: srcHeight };
  }
  if (srcWidth >= srcHeight) {
    const ratio = maxSide / srcWidth;
    return { width: maxSide, height: Math.max(1, Math.round(srcHeight * ratio)) };
  }
  const ratio = maxSide / srcHeight;
  return { width: Math.max(1, Math.round(srcWidth * ratio)), height: maxSide };
}

function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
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

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
