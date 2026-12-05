import "dotenv/config"
import { prisma } from "../lib/prisma"
import { validateSeedAdminPassword } from "../lib/admin-security"
import bcrypt from "bcryptjs"

async function main() {
  const adminEmail =
    process.env.SEED_ADMIN_EMAIL?.trim() || "admin@mirrormatch.com"
  const adminName = process.env.SEED_ADMIN_NAME?.trim() || "Admin"

  // Check if admin already exists
  const existingAdmin = await prisma.user.findUnique({
    where: { email: adminEmail },
  })

  if (existingAdmin) {
    console.log("Admin user already exists. Skipping seed.")
    return
  }

  const adminPassword = process.env.SEED_ADMIN_PASSWORD
  const validation = validateSeedAdminPassword(adminPassword)
  if (!validation.valid || !adminPassword) {
    console.error(`Error: ${validation.error}`)
    console.error(
      "Usage: SEED_ADMIN_PASSWORD='<strong-password>' npm run db:seed"
    )
    process.exit(1)
  }

  const passwordHash = await bcrypt.hash(adminPassword, 12)

  await prisma.user.create({
    data: {
      name: adminName,
      email: adminEmail,
      passwordHash,
      role: "ADMIN",
      points: 0,
    },
  })

  console.log(`Created initial admin user: ${adminEmail}`)
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
