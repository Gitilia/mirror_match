import { join, resolve } from "path"
import {
  detectImageFormat,
  generateUploadFilename,
  getContentTypeForFilename,
  getUploadsDir,
  isSafeUploadFilename,
  isValidExternalPhotoUrl,
  resolveManagedUploadPath,
  resolveUploadFilePath,
} from "@/lib/uploads"

describe("lib/uploads", () => {
  const originalUploadsDir = process.env.UPLOADS_DIR

  afterEach(() => {
    if (originalUploadsDir === undefined) {
      delete process.env.UPLOADS_DIR
    } else {
      process.env.UPLOADS_DIR = originalUploadsDir
    }
  })

  describe("getUploadsDir", () => {
    it("defaults to a directory outside public/", () => {
      delete process.env.UPLOADS_DIR
      const dir = getUploadsDir()
      expect(dir).toBe(resolve(join(process.cwd(), "data", "uploads")))
      expect(dir).not.toContain(join(process.cwd(), "public"))
    })

    it("respects UPLOADS_DIR override", () => {
      process.env.UPLOADS_DIR = "/tmp/custom-mirrormatch-uploads"
      expect(getUploadsDir()).toBe(resolve("/tmp/custom-mirrormatch-uploads"))
    })
  })

  describe("detectImageFormat", () => {
    it("detects JPEG magic bytes", () => {
      const buf = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10])
      expect(detectImageFormat(buf)).toEqual({
        ext: "jpg",
        mimeType: "image/jpeg",
      })
    })

    it("detects PNG magic bytes", () => {
      const buf = Buffer.from([
        0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00,
      ])
      expect(detectImageFormat(buf)).toEqual({
        ext: "png",
        mimeType: "image/png",
      })
    })

    it("detects WebP magic bytes", () => {
      const buf = Buffer.concat([
        Buffer.from("RIFF", "ascii"),
        Buffer.from([0x24, 0x00, 0x00, 0x00]),
        Buffer.from("WEBP", "ascii"),
        Buffer.from("VP8 ", "ascii"),
      ])
      expect(detectImageFormat(buf)).toEqual({
        ext: "webp",
        mimeType: "image/webp",
      })
    })

    it("rejects SVG, HTML, GIF, and arbitrary text", () => {
      expect(
        detectImageFormat(
          Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')
        )
      ).toBeNull()
      expect(
        detectImageFormat(Buffer.from("<!DOCTYPE html><html><script>alert(1)</script></html>"))
      ).toBeNull()
      expect(detectImageFormat(Buffer.from("GIF89a"))).toBeNull()
      expect(detectImageFormat(Buffer.from("hello"))).toBeNull()
      expect(detectImageFormat(Buffer.alloc(0))).toBeNull()
    })
  })

  describe("filename & path validation", () => {
    it("accepts generated upload filenames and resolves inside uploads dir", () => {
      const name = generateUploadFilename("png")
      expect(isSafeUploadFilename(name)).toBe(true)
      expect(getContentTypeForFilename(name)).toBe("image/png")

      const resolved = resolveUploadFilePath(name)
      expect(resolved).toBe(resolve(getUploadsDir(), name))

      const managed = resolveManagedUploadPath(`/api/uploads/${name}`)
      expect(managed).toBe(resolved)
    })

    it("rejects svg, html, traversal, and non-managed paths", () => {
      expect(isSafeUploadFilename("xss.svg")).toBe(false)
      expect(isSafeUploadFilename("xss.html")).toBe(false)
      expect(isSafeUploadFilename("../secret.jpg")).toBe(false)
      expect(isSafeUploadFilename("sub/dir.jpg")).toBe(false)
      expect(isSafeUploadFilename("..")).toBe(false)

      expect(resolveUploadFilePath("../etc/passwd")).toBeNull()
      expect(resolveUploadFilePath("evil.svg")).toBeNull()

      // Finding 4: /uploads/ with .. traversal must never resolve
      expect(resolveManagedUploadPath("/uploads/../../package.json")).toBeNull()
      expect(resolveManagedUploadPath("/uploads/123-abc.jpg")).toBeNull()
      expect(resolveManagedUploadPath("/api/uploads/../../package.json")).toBeNull()
      expect(resolveManagedUploadPath("/api/uploads/not-generated.jpg")).toBeNull()
      expect(resolveManagedUploadPath("/api/uploads/123-abc.svg")).toBeNull()
      expect(resolveManagedUploadPath("https://example.com/photo.jpg")).toBeNull()
    })
  })

  describe("isValidExternalPhotoUrl", () => {
    it("allows only http and https URLs", () => {
      expect(isValidExternalPhotoUrl("https://example.com/a.jpg")).toBe(true)
      expect(isValidExternalPhotoUrl("http://example.com/a.png")).toBe(true)
      expect(isValidExternalPhotoUrl("/uploads/../../etc/passwd")).toBe(false)
      expect(isValidExternalPhotoUrl("/api/uploads/123-abc.jpg")).toBe(false)
      expect(isValidExternalPhotoUrl("javascript:alert(1)")).toBe(false)
      expect(isValidExternalPhotoUrl("file:///etc/passwd")).toBe(false)
    })
  })
})
