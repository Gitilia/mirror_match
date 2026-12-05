import bcrypt from "bcryptjs"
import {
  assertNoDefaultAdminPassword,
  isLegacyDefaultPassword,
  LEGACY_DEFAULT_ADMIN_PASSWORD,
  validateSeedAdminPassword,
} from "@/lib/admin-security"

describe("lib/admin-security", () => {
  describe("validateSeedAdminPassword", () => {
    it("rejects missing, weak, or legacy default passwords", () => {
      expect(validateSeedAdminPassword(undefined).valid).toBe(false)
      expect(validateSeedAdminPassword("").valid).toBe(false)
      expect(validateSeedAdminPassword("   ").valid).toBe(false)
      expect(validateSeedAdminPassword(LEGACY_DEFAULT_ADMIN_PASSWORD).valid).toBe(
        false
      )
      expect(validateSeedAdminPassword("short12345").valid).toBe(false)
    })

    it("accepts a strong out-of-band password", () => {
      expect(
        validateSeedAdminPassword("correct-horse-battery-staple-2026").valid
      ).toBe(true)
    })
  })

  describe("isLegacyDefaultPassword & assertNoDefaultAdminPassword", () => {
    it("detects legacy default password hash and refuses startup", async () => {
      const legacyHash = await bcrypt.hash(LEGACY_DEFAULT_ADMIN_PASSWORD, 4)
      expect(await isLegacyDefaultPassword(legacyHash)).toBe(true)

      const mockDb = {
        user: {
          findMany: jest.fn().mockResolvedValue([
            {
              id: "admin-1",
              email: "admin@mirrormatch.com",
              passwordHash: legacyHash,
            },
          ]),
        },
      }

      await expect(assertNoDefaultAdminPassword(mockDb)).rejects.toThrow(
        /Refusing to start/
      )
    })

    it("allows startup when all admins have non-default passwords", async () => {
      const strongHash = await bcrypt.hash("a-very-strong-unique-password-99", 4)
      expect(await isLegacyDefaultPassword(strongHash)).toBe(false)

      const mockDb = {
        user: {
          findMany: jest.fn().mockResolvedValue([
            {
              id: "admin-1",
              email: "admin@mirrormatch.com",
              passwordHash: strongHash,
            },
          ]),
        },
      }

      await expect(assertNoDefaultAdminPassword(mockDb)).resolves.toBeUndefined()
    })
  })
})
