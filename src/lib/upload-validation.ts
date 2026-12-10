const MAX_BYTES = 5 * 1024 * 1024; // 5 MB

export type AllowedUploadKind = "image" | "receipt";

function detectMagicMime(bytes: Uint8Array): string | null {
  if (bytes.length < 12) return null;

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }

  // WEBP: RIFF....WEBP
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "image/webp";
  }

  // PDF: %PDF-
  if (
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  ) {
    return "application/pdf";
  }

  return null;
}

const MIME_TO_EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
};

export async function validateUploadedFile(
  file: File,
  kind: AllowedUploadKind
): Promise<{ ok: true; mime: string; ext: string; buffer: Buffer } | { ok: false; error: string }> {
  if (!file || file.size === 0) {
    return { ok: false, error: "Select a non-empty file to upload." };
  }
  if (file.size > MAX_BYTES) {
    return { ok: false, error: "File size must not exceed 5 MB." };
  }

  const arrayBuf = await file.arrayBuffer();
  const bytes = new Uint8Array(arrayBuf);
  const detectedMime = detectMagicMime(bytes);

  const allowedMimes =
    kind === "receipt"
      ? ["image/jpeg", "image/png", "image/webp", "application/pdf"]
      : ["image/jpeg", "image/png", "image/webp"];

  if (!detectedMime || !allowedMimes.includes(detectedMime)) {
    return {
      ok: false,
      error:
        kind === "receipt"
          ? "Receipt must be a valid JPEG, PNG, WEBP, or PDF file."
          : "Image must be a valid JPEG, PNG, or WEBP file.",
    };
  }

  return {
    ok: true,
    mime: detectedMime,
    ext: MIME_TO_EXT[detectedMime] ?? "bin",
    buffer: Buffer.from(arrayBuf),
  };
}
