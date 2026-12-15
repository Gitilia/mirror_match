import bcrypt from "bcryptjs"

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10)
}

export function normalizeString(str: string): string {
  return str.trim().toLowerCase()
}

// Only same-site paths. "//host" and "/\host" are treated as absolute URLs by browsers.
export function safeCallbackUrl(raw: string | null, fallback = "/photos"): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//") || raw.includes("\\")) {
    return fallback
  }
  return raw
}
