export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") {
    return
  }

  // Skip during build phase when no live database is connected
  if (process.env.NEXT_PHASE === "phase-production-build") {
    return
  }

  const { assertNoDefaultAdminPassword } = await import("./lib/admin-security")
  await assertNoDefaultAdminPassword()
}
