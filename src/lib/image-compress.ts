/**
 * Kompres foto struk di browser menggunakan Canvas sebelum dikirim ke Gemini AI & Vercel Blob.
 * Foto 4-8 MB dari kamera HP umumnya turun ke ~180-350 KB dengan teks tetap tajam untuk OCR.
 */
export interface CompressedImageResult {
  file: File;
  originalSize: number;
  compressedSize: number;
  wasCompressed: boolean;
}

const MAX_DIMENSION = 1600;
const TARGET_SKIP_BYTES = 280 * 1024; // 280 KB
const JPEG_QUALITY = 0.82;

export async function compressReceiptImage(
  file: File
): Promise<CompressedImageResult> {
  const originalSize = file.size;

  // Skip if already lightweight JPEG/WEBP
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

    // White background so transparent PNGs render cleanly as JPEG
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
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
    // Graceful fallback if browser cannot decode format (e.g., HEIC on desktop)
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
