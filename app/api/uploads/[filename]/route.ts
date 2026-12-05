import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { logger } from "@/lib/logger"
import {
  getContentTypeForFilename,
  resolveUploadFilePath,
} from "@/lib/uploads"
import { readFile } from "fs/promises"
import { existsSync } from "fs"

export const dynamic = "force-dynamic"

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ filename: string }> }
) {
  let filename: string | undefined
  try {
    const session = await auth()
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    filename = (await params).filename

    const filepath = resolveUploadFilePath(filename)
    const contentType = getContentTypeForFilename(filename)
    if (!filepath || !contentType) {
      return NextResponse.json({ error: "Invalid filename" }, { status: 400 })
    }

    if (!existsSync(filepath)) {
      logger.warn("File not found", { filename })
      return NextResponse.json({ error: "File not found" }, { status: 404 })
    }

    const fileBuffer = await readFile(filepath)

    return new NextResponse(fileBuffer, {
      headers: {
        "Content-Type": contentType,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, max-age=3600",
      },
    })
  } catch (error) {
    logger.error("Error serving file", {
      filename: filename || "unknown",
      error: error instanceof Error ? error : new Error(String(error)),
    })
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    )
  }
}
