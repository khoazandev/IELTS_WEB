// R2 Upload Service - Cloudflare R2 audio file uploads
const crypto = require("crypto");
const { S3Client, PutObjectCommand } = require("@aws-sdk/client-s3");
const { uploadConfig } = require("../../config/upload.config");

class R2UploadService {
  s3Client;

  constructor() {
    this.s3Client = new S3Client({
      region: "auto",
      endpoint: `https://${uploadConfig.r2.accountId}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: uploadConfig.r2.accessKeyId,
        secretAccessKey: uploadConfig.r2.secretAccessKey,
      },
    });
  }

  /**
   * Upload audio file to Cloudflare R2
   * @param file - Multer file object
   * @param userId - User ID for organizing files
   * @returns Public URL of uploaded file
   */
  async uploadAudio(file, userId) {
    if (
      !uploadConfig.r2.accountId ||
      !uploadConfig.r2.accessKeyId ||
      !uploadConfig.r2.secretAccessKey
    ) {
      throw new Error("Cloudflare R2 credentials are not configured");
    }

    const safeUserId = String(userId).replace(/[^a-zA-Z0-9_-]/g, "");
    if (!safeUserId) {
      throw new Error("Invalid userId for audio upload");
    }

    // Generate unique filename with allowlisted extension
    const timestamp = Date.now();
    const randomStr = crypto.randomUUID();
    const rawExt = (file.originalname || "").split(".").pop()?.toLowerCase() || "";
    const extension = uploadConfig.allowedAudioFormats.includes(rawExt)
      ? rawExt
      : "mp3";
    const key = `speaking/${safeUserId}/${timestamp}-${randomStr}.${extension}`;

    // Upload to R2
    await this.s3Client.send(
      new PutObjectCommand({
        Bucket: uploadConfig.r2.bucketName,
        Key: key,
        Body: file.buffer,
        ContentType: file.mimetype,
      })
    );

    // Return public URL without double slashes
    const baseUrl = (
      uploadConfig.r2.publicUrl ||
      `https://${uploadConfig.r2.bucketName}.r2.dev`
    ).replace(/\/+$/, "");

    return `${baseUrl}/${key}`;
  }
}

module.exports = { R2UploadService };
