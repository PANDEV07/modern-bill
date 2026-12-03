import { del, put } from "@vercel/blob";

export function isBlobConfigured(): boolean {
  const token = process.env.BLOB_READ_WRITE_TOKEN;
  return Boolean(
    token &&
      token.trim().length > 10 &&
      !token.includes("your-vercel-blob-token")
  );
}

export async function uploadReceiptToBlob(params: {
  tripId: string;
  fileName: string;
  buffer: Buffer;
  mimeType: string;
}): Promise<string | null> {
  if (!isBlobConfigured()) {
    // Graceful fallback if user connected Neon Postgres before adding Vercel Blob
    if (params.buffer.byteLength <= 1_000_000) {
      return `data:${params.mimeType};base64,${params.buffer.toString("base64")}`;
    }
    return null;
  }

  const safeExt =
    params.fileName
      .split(".")
      .pop()
      ?.toLowerCase()
      .replace(/[^a-z0-9]/g, "") || "jpg";

  const pathname = `receipts/${params.tripId}/struk-${Date.now()}.${safeExt}`;

  try {
    const blob = await put(pathname, params.buffer, {
      access: "public",
      contentType: params.mimeType,
      addRandomSuffix: true,
    });
    return blob.url;
  } catch (err) {
    console.warn("Gagal upload foto struk ke Vercel Blob:", err);
    return null;
  }
}

export async function deleteReceiptFromBlob(
  url: string | null | undefined
): Promise<void> {
  if (!url || !isBlobConfigured()) return;
  if (!url.startsWith("https://") || !url.includes("blob.vercel-storage.com")) {
    return;
  }
  try {
    await del(url);
  } catch (err) {
    console.warn("Gagal menghapus foto struk dari Vercel Blob:", err);
  }
}
