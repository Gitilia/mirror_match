import bcrypt from "bcryptjs"
import { prisma } from "./prisma"

export const LEGACY_DEFAULT_ADMIN_PASSWORD = "admin123"
export const MIN_ADMIN_PASSWORD_LENGTH = 12

export interface SeedPasswordValidationResult {
  valid: boolean
  error?: string
}

/**
 * Validate the out-of-band admin password supplied when seeding.
 */
export function validateSeedAdminPassword(
  password: string | undefined
): SeedPasswordValidationResult {
  if (!password || !password.trim()) {
    return {
      valid: false,
      error:
        "SEED_ADMIN_PASSWORD environment variable is required to create the initial admin user out of band.",
    }
  }

  if (password === LEGACY_DEFAULT_ADMIN_PASSWORD) {
    return {
      valid: false,
      error:
        "SEED_ADMIN_PASSWORD must not use the legacy default password.",
    }
  }

  if (password.length < MIN_ADMIN_PASSWORD_LENGTH) {
    return {
      valid: false,
      error: `SEED_ADMIN_PASSWORD must be at least ${MIN_ADMIN_PASSWORD_LENGTH} characters long.`,
    }
  }

  return { valid: true }
}

/**
 * Check whether a stored bcrypt hash matches the legacy seeded default password.
 */
export async function isLegacyDefaultPassword(
  passwordHash: string
): Promise<boolean> {
  if (!passwordHash) {
    return false
  }
  return bcrypt.compare(LEGACY_DEFAULT_ADMIN_PASSWORD, passwordHash)
}

interface AdminUserLookup {
  user: {
    findMany: (args: {
      where: { role: "ADMIN" }
      select: { id: true; email: true; passwordHash: true }
    }) => Promise<Array<{ id: string; email: string; passwordHash: string }>>
  }
}

/**
 * Refuse server startup if any ADMIN account still uses the legacy seeded default password.
 */
export async function assertNoDefaultAdminPassword(
  db: AdminUserLookup = prisma
): Promise<void> {
  const admins = await db.user.findMany({
    where: { role: "ADMIN" },
    select: { id: true, email: true, passwordHash: true },
  })

  for (const admin of admins) {
    if (await isLegacyDefaultPassword(admin.passwordHash)) {
      throw new Error(
        `Refusing to start: admin account (${admin.email}) still uses the legacy seeded default password. Reset the password out of band before starting the server.`
      )
    }
  }
}
