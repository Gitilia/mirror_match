import { randomBytes } from "crypto"
import { basename, join, resolve, sep } from "path"

export type AllowedImageExtension = "jpg" | "png" | "webp"
export type AllowedImageMimeType = "image/jpeg" | "image/png" | "image/webp"

export interface DetectedImageFormat {
  ext: AllowedImageExtension
  mimeType: AllowedImageMimeType
}

// Strict basename for served uploads: alphanumeric, hyphen, underscore + allowlisted image extension
const SAFE_UPLOAD_FILENAME_RE = /^[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp)$/

// Strict basename for server-generated uploads: <timestamp>-[<index>-]<random>.<ext>
const GENERATED_UPLOAD_FILENAME_RE = /^[0-9]+-(?:[0-9]+-)?[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp)$/

const API_UPLOADS_PREFIX = "/api/uploads/"

/**
 * Returns the absolute directory where user-uploaded files are stored.
 * Intentionally outside `public/` so uploads are never served directly
 * as unauthenticated static assets.
 */
export function getUploadsDir(): string {
  const configured = process.env.UPLOADS_DIR?.trim()
  if (configured) {
    return resolve(configured)
  }
  return resolve(join(process.cwd(), "data", "uploads"))
}

/**
 * Detect allowlisted image format (JPEG, PNG, WebP) from magic bytes.
 * Returns null for any other format (including SVG, HTML, GIF, or arbitrary data).
 */
export function detectImageFormat(buffer: Buffer): DetectedImageFormat | null {
  if (!buffer || buffer.length < 3) {
    return null
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { ext: "jpg", mimeType: "image/jpeg" }
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { ext: "png", mimeType: "image/png" }
  }

  // WebP: RIFF....WEBP
  if (
    buffer.length >= 12 &&
    buffer[0] === 0x52 && // R
    buffer[1] === 0x49 && // I
    buffer[2] === 0x46 && // F
    buffer[3] === 0x46 && // F
    buffer[8] === 0x57 && // W
    buffer[9] === 0x45 && // E
    buffer[10] === 0x42 && // B
    buffer[11] === 0x50 // P
  ) {
    return { ext: "webp", mimeType: "image/webp" }
  }

  return null
}

/**
 * Generate a safe server-side filename using a timestamp, cryptographically
 * random hex bytes, and the magic-byte-verified extension.
 */
export function generateUploadFilename(
  ext: AllowedImageExtension,
  index?: number
): string {
  const timestamp = Date.now()
  const randomStr = randomBytes(12).toString("hex")
  return index !== undefined
    ? `${timestamp}-${index}-${randomStr}.${ext}`
    : `${timestamp}-${randomStr}.${ext}`
}

/**
 * Validate that a filename is a safe, single-segment image basename.
 */
export function isSafeUploadFilename(filename: string): boolean {
  if (!filename || basename(filename) !== filename) {
    return false
  }
  if (filename.includes("..") || filename.includes("/") || filename.includes("\\")) {
    return false
  }
  return SAFE_UPLOAD_FILENAME_RE.test(filename)
}

/**
 * Map an allowlisted upload filename to its MIME Content-Type.
 */
export function getContentTypeForFilename(
  filename: string
): AllowedImageMimeType | null {
  if (!isSafeUploadFilename(filename)) {
    return null
  }
  const ext = filename.split(".").pop()?.toLowerCase()
  if (ext === "jpg" || ext === "jpeg") return "image/jpeg"
  if (ext === "png") return "image/png"
  if (ext === "webp") return "image/webp"
  return null
}

/**
 * Resolve a validated filename inside the uploads directory.
 * Returns null if the filename is invalid or escapes the uploads directory.
 */
export function resolveUploadFilePath(filename: string): string | null {
  if (!isSafeUploadFilename(filename)) {
    return null
  }
  const uploadsDir = getUploadsDir()
  const resolvedPath = resolve(uploadsDir, filename)
  if (!resolvedPath.startsWith(uploadsDir + sep)) {
    return null
  }
  return resolvedPath
}

/**
 * Resolve a stored photo URL to a server-generated upload file inside the
 * uploads directory for safe deletion.
 * Only accepts `/api/uploads/<generated-basename>` and never resolves
 * traversal paths or files outside the uploads directory.
 */
export function resolveManagedUploadPath(photoUrl: string): string | null {
  if (!photoUrl || !photoUrl.startsWith(API_UPLOADS_PREFIX)) {
    return null
  }
  const candidate = photoUrl.slice(API_UPLOADS_PREFIX.length)
  if (!GENERATED_UPLOAD_FILENAME_RE.test(candidate)) {
    return null
  }
  return resolveUploadFilePath(candidate)
}

/**
 * Validate external URL fallback uploads: only http:// and https:// URLs are allowed.
 */
export function isValidExternalPhotoUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl)
    return parsed.protocol === "http:" || parsed.protocol === "https:"
  } catch {
    return false
  }
}
