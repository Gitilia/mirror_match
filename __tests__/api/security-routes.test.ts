/**
 * @jest-environment node
 */
import { mkdtempSync, writeFileSync, existsSync, rmSync } from "fs"
import { tmpdir } from "os"
import { join } from "path"
import { NextRequest } from "next/server"

const mockAuth = jest.fn()
const mockPhotoFindFirst = jest.fn()
const mockPhotoFindUnique = jest.fn()
const mockPhotoCreate = jest.fn()
const mockPhotoDelete = jest.fn()
const mockGuessDeleteMany = jest.fn()
const mockUserFindMany = jest.fn()

jest.mock("@/lib/auth", () => ({
  auth: () => mockAuth(),
}))

jest.mock("@/lib/prisma", () => ({
  prisma: {
    photo: {
      findFirst: (...args: unknown[]) => mockPhotoFindFirst(...args),
      findUnique: (...args: unknown[]) => mockPhotoFindUnique(...args),
      create: (...args: unknown[]) => mockPhotoCreate(...args),
      delete: (...args: unknown[]) => mockPhotoDelete(...args),
    },
    guess: {
      deleteMany: (...args: unknown[]) => mockGuessDeleteMany(...args),
    },
    user: {
      findMany: (...args: unknown[]) => mockUserFindMany(...args),
    },
  },
}))

jest.mock("@/lib/email", () => ({
  sendNewPhotoEmail: jest.fn().mockResolvedValue(undefined),
}))

jest.mock("@/lib/activity-log", () => ({
  logActivity: jest.fn(),
}))

import { GET as getUpload } from "@/app/api/uploads/[filename]/route"
import { POST as uploadPhoto } from "@/app/api/photos/upload/route"
import { DELETE as deletePhoto } from "@/app/api/photos/[photoId]/route"

describe("Security regression tests for API routes", () => {
  let tempDir: string
  const originalUploadsDir = process.env.UPLOADS_DIR

  beforeEach(() => {
    jest.clearAllMocks()
    tempDir = mkdtempSync(join(tmpdir(), "mirrormatch-uploads-test-"))
    process.env.UPLOADS_DIR = tempDir
    mockUserFindMany.mockResolvedValue([])
  })

  afterEach(() => {
    if (originalUploadsDir === undefined) {
      delete process.env.UPLOADS_DIR
    } else {
      process.env.UPLOADS_DIR = originalUploadsDir
    }
    rmSync(tempDir, { recursive: true, force: true })
  })

  describe("GET /api/uploads/[filename]", () => {
    it("returns 401 when unauthenticated", async () => {
      mockAuth.mockResolvedValue(null)
      const req = new NextRequest("http://localhost:3000/api/uploads/test.png")
      const res = await getUpload(req, {
        params: Promise.resolve({ filename: "test.png" }),
      })
      expect(res.status).toBe(401)
    })

    it("rejects non-allowlisted extensions and traversal even when authenticated", async () => {
      mockAuth.mockResolvedValue({ user: { id: "u1", role: "USER" } })

      for (const badName of ["xss.svg", "xss.html", "../secret.png"]) {
        const req = new NextRequest(`http://localhost:3000/api/uploads/${encodeURIComponent(badName)}`)
        const res = await getUpload(req, {
          params: Promise.resolve({ filename: badName }),
        })
        expect(res.status).toBe(400)
      }
    })

    it("serves an allowlisted image with private caching and nosniff when authenticated", async () => {
      mockAuth.mockResolvedValue({ user: { id: "u1", role: "USER" } })
      const pngBytes = Buffer.from([
        0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
      ])
      writeFileSync(join(tempDir, "1700000000000-abcdef.png"), pngBytes)

      const req = new NextRequest(
        "http://localhost:3000/api/uploads/1700000000000-abcdef.png"
      )
      const res = await getUpload(req, {
        params: Promise.resolve({ filename: "1700000000000-abcdef.png" }),
      })
      expect(res.status).toBe(200)
      expect(res.headers.get("content-type")).toBe("image/png")
      expect(res.headers.get("x-content-type-options")).toBe("nosniff")
      expect(res.headers.get("cache-control")).toMatch(/^private,/)
    })
  })

  describe("POST /api/photos/upload", () => {
    it("rejects SVG and HTML files even when caller claims image/jpeg MIME type", async () => {
      mockAuth.mockResolvedValue({
        user: { id: "u1", email: "u1@example.com", role: "USER" },
      })

      const formData = new FormData()
      formData.append("answerName", "Alice")
      formData.append(
        "file",
        new File(["<svg><script>alert(1)</script></svg>"], "evil.svg", {
          type: "image/jpeg",
        })
      )

      const req = new NextRequest("http://localhost:3000/api/photos/upload", {
        method: "POST",
        body: formData,
      })

      const res = await uploadPhoto(req)
      expect(res.status).toBe(400)
      const body = await res.json()
      expect(body.error).toMatch(/JPEG, PNG, and WebP/i)
    })

    it("stores valid PNG under magic-byte extension regardless of caller filename", async () => {
      mockAuth.mockResolvedValue({
        user: { id: "u1", email: "u1@example.com", role: "USER" },
      })
      mockPhotoFindFirst.mockResolvedValue(null)
      mockPhotoCreate.mockImplementation(async ({ data }: { data: { url: string; answerName: string; points: number } }) => ({
        id: "photo-1",
        ...data,
        uploader: { name: "User One" },
      }))

      const pngBytes = new Uint8Array([
        0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00,
      ])
      const formData = new FormData()
      formData.append("answerName", "Alice")
      formData.append(
        "file",
        new File([pngBytes], "spoofed.html", { type: "image/png" })
      )

      const req = new NextRequest("http://localhost:3000/api/photos/upload", {
        method: "POST",
        body: formData,
      })

      const res = await uploadPhoto(req)
      expect(res.status).toBe(201)
      const body = await res.json()
      expect(body.photo.url).toMatch(/^\/api\/uploads\/[0-9]+-[a-f0-9]+\.png$/)
      const savedFilename = body.photo.url.replace("/api/uploads/", "")
      expect(existsSync(join(tempDir, savedFilename))).toBe(true)
    })

    it("rejects non-http(s) URL uploads such as /uploads/ traversal paths", async () => {
      mockAuth.mockResolvedValue({
        user: { id: "u1", email: "u1@example.com", role: "USER" },
      })

      const formData = new FormData()
      formData.append("answerName", "Alice")
      formData.append("url", "/uploads/../../package.json")

      const req = new NextRequest("http://localhost:3000/api/photos/upload", {
        method: "POST",
        body: formData,
      })

      const res = await uploadPhoto(req)
      expect(res.status).toBe(400)
    })
  })

  describe("DELETE /api/photos/[photoId]", () => {
    it("does not unlink files outside uploads dir when photo.url contains traversal", async () => {
      mockAuth.mockResolvedValue({
        user: { id: "admin-1", role: "ADMIN" },
      })

      // Create a canary file outside tempDir
      const outsideDir = mkdtempSync(join(tmpdir(), "mirrormatch-canary-"))
      const canaryFile = join(outsideDir, "important.txt")
      writeFileSync(canaryFile, "do not delete")

      try {
        mockPhotoFindUnique.mockResolvedValue({
          id: "photo-evil",
          url: `/uploads/../../../../${canaryFile}`,
        })
        mockGuessDeleteMany.mockResolvedValue({ count: 0 })
        mockPhotoDelete.mockResolvedValue({ id: "photo-evil" })

        const req = new NextRequest(
          "http://localhost:3000/api/photos/photo-evil",
          { method: "DELETE" }
        )
        const res = await deletePhoto(req, {
          params: Promise.resolve({ photoId: "photo-evil" }),
        })

        expect(res.status).toBe(200)
        expect(existsSync(canaryFile)).toBe(true)
      } finally {
        rmSync(outsideDir, { recursive: true, force: true })
      }
    })

    it("unlinks a server-generated upload inside UPLOADS_DIR", async () => {
      mockAuth.mockResolvedValue({
        user: { id: "admin-1", role: "ADMIN" },
      })

      const filename = "1700000000000-abcdef123456.jpg"
      const targetFile = join(tempDir, filename)
      writeFileSync(targetFile, Buffer.from([0xff, 0xd8, 0xff]))

      mockPhotoFindUnique.mockResolvedValue({
        id: "photo-1",
        url: `/api/uploads/${filename}`,
      })
      mockGuessDeleteMany.mockResolvedValue({ count: 0 })
      mockPhotoDelete.mockResolvedValue({ id: "photo-1" })

      const req = new NextRequest("http://localhost:3000/api/photos/photo-1", {
        method: "DELETE",
      })
      const res = await deletePhoto(req, {
        params: Promise.resolve({ photoId: "photo-1" }),
      })

      expect(res.status).toBe(200)
      expect(existsSync(targetFile)).toBe(false)
    })
  })

  describe("Debug session route removal", () => {
    it("has removed app/api/debug/session/route.ts", () => {
      expect(
        existsSync(join(process.cwd(), "app", "api", "debug", "session", "route.ts"))
      ).toBe(false)
    })
  })
})
