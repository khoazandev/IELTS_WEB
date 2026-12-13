// Speaking Record Controller - Handle speaking recordings

const prisma = require("../../config/database.config");
const { SpeakingRecordingService } = require("../../services/speaking/speaking-recording.service");
const multer = require("multer");
const { uploadConfig } = require("../../config/upload.config");
const { catchAsync } = require("../../utils/helpers/catch-async.helper");

const ALLOWED_AUDIO_MIMES = new Set([
  "audio/mpeg",
  "audio/mp3",
  "audio/wav",
  "audio/wave",
  "audio/x-wav",
  "audio/ogg",
  "audio/mp4",
  "audio/x-m4a",
  "audio/webm",
  "video/webm",
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: uploadConfig.maxAudioFileSize },
  fileFilter: (_req, file, cb) => {
    const ext = file.originalname.split(".").pop()?.toLowerCase();
    const validExt = Boolean(ext && uploadConfig.allowedAudioFormats.includes(ext));
    const validMime = ALLOWED_AUDIO_MIMES.has(file.mimetype);
    if (validExt && validMime) {
      cb(null, true);
    } else {
      cb(new Error(`Invalid audio format. Allowed: ${uploadConfig.allowedAudioFormats.join(", ")}`));
    }
  },
});

class SpeakingRecordController {
  recordingService;
  uploadMiddleware = upload.single("audio");

  constructor() {
    this.recordingService = new SpeakingRecordingService();
  }

  // POST /api/speaking/attempts
  createAttempt = catchAsync(async (req, res, next) => {
    const { testAttemptId, speakingPromptId } = req.validatedBody || req.body;
    const userId = req.user?.id;

    if (!userId) {
      return res.status(401).json({
        success: false,
        error: { code: "UNAUTHORIZED", message: "User not authenticated" },
      });
    }

    if (
      testAttemptId === undefined ||
      testAttemptId === null ||
      !/^\d+$/.test(String(testAttemptId)) ||
      (speakingPromptId !== undefined &&
        speakingPromptId !== null &&
        !/^\d+$/.test(String(speakingPromptId)))
    ) {
      return res.status(400).json({
        success: false,
        error: { code: "INVALID_PARAMS", message: "Invalid testAttemptId or speakingPromptId" },
      });
    }

    // Verify parent TestAttempt belongs to authenticated user
    const testAttempt = await prisma.testAttempt.findFirst({
      where: {
        id: BigInt(testAttemptId),
        userId: BigInt(userId),
      },
      select: { id: true },
    });

    if (!testAttempt) {
      return res.status(404).json({
        success: false,
        error: { code: "NOT_FOUND", message: "Test attempt not found" },
      });
    }

    const recordId = await this.recordingService.createAttempt(
      BigInt(testAttemptId),
      speakingPromptId ? BigInt(speakingPromptId) : null
    );

    return res.status(201).json({
      success: true,
      message: "Speaking attempt created successfully",
      data: {
        attemptId: Number(recordId),
      },
    });
  });

  // POST /api/speaking/attempts/:id/upload
  uploadRecording = catchAsync(async (req, res, next) => {
    const { id } = req.params;
    const userId = req.user?.id;

    if (!userId) {
      return res.status(401).json({
        success: false,
        error: { code: "UNAUTHORIZED", message: "User not authenticated" },
      });
    }

    if (!/^\d+$/.test(String(id))) {
      return res.status(400).json({
        success: false,
        error: { code: "INVALID_PARAMS", message: "Invalid attempt ID" },
      });
    }

    if (!req.file) {
      return res.status(400).json({
        success: false,
        error: { code: "NO_FILE", message: "No audio file provided" },
      });
    }

    // Verify recording exists and its parent attempt belongs to req.user.id before writing
    const recording = await this.recordingService.getRecordingById(BigInt(id));
    if (!recording) {
      return res.status(404).json({
        success: false,
        error: { code: "NOT_FOUND", message: "Recording not found" },
      });
    }

    if (!recording.testAttempt || recording.testAttempt.userId !== BigInt(userId)) {
      return res.status(403).json({
        success: false,
        error: { code: "FORBIDDEN", message: "You do not have permission to upload to this recording" },
      });
    }

    // Process through full pipeline (blocking for MVP)
    await this.recordingService.uploadAndProcess(
      BigInt(id),
      req.file,
      String(userId)
    );

    return res.json({
      success: true,
      message: "Audio uploaded and processing completed",
      data: { attemptId: Number(id) },
    });
  });

  // GET /api/speaking/attempts/:id
  getRecording = catchAsync(async (req, res, next) => {
    const { id } = req.params;
    const userId = req.user?.id;

    if (!userId) {
      return res.status(401).json({
        success: false,
        error: { code: "UNAUTHORIZED", message: "User not authenticated" },
      });
    }

    if (!/^\d+$/.test(String(id))) {
      return res.status(400).json({
        success: false,
        error: { code: "INVALID_PARAMS", message: "Invalid attempt ID" },
      });
    }

    const recording = await this.recordingService.getRecordingById(
      BigInt(id)
    );

    if (!recording) {
      return res.status(404).json({
        success: false,
        error: { code: "NOT_FOUND", message: "Recording not found" },
      });
    }

    if (
      !recording.testAttempt ||
      (recording.testAttempt.userId !== BigInt(userId) && req.user?.role !== "admin")
    ) {
      return res.status(403).json({
        success: false,
        error: { code: "FORBIDDEN", message: "You do not have permission to access this recording" },
      });
    }

    // Parse feedback JSON if it's a string
    let feedback;
    try {
      feedback =
        typeof recording.feedback === "string"
          ? JSON.parse(recording.feedback)
          : recording.feedback;
    } catch {
      feedback = null;
    }

    return res.json({
      success: true,
      data: {
        id: Number(recording.id),
        status: recording.status || "unknown",
        audioUrl: recording.audioUrl,
        transcript: recording.transcript,
        bandScore: recording.bandScore ? Number(recording.bandScore) : null,
        scores: recording.scoresJson || null,
        feedback: feedback,
        errorMessage: recording.errorMessage || null,
        recordedAt: recording.recordedAt,
        processedAt: recording.processedAt || null,
      },
    });
  });

  // GET /api/speaking/recordings/:recordingId/feedback (legacy compatibility)
  getFeedback = catchAsync(async (req, res, next) => {
    const { recordingId } = req.params;
    const userId = req.user?.id;

    if (!userId) {
      return res.status(401).json({
        success: false,
        error: { code: "UNAUTHORIZED", message: "User not authenticated" },
      });
    }

    if (!/^\d+$/.test(String(recordingId))) {
      return res.status(400).json({
        success: false,
        error: { code: "INVALID_PARAMS", message: "Invalid recording ID" },
      });
    }

    const recording = await this.recordingService.getRecordingById(
      BigInt(recordingId)
    );

    if (!recording) {
      return res.status(404).json({
        success: false,
        error: { code: "NOT_FOUND", message: "Recording not found" },
      });
    }

    if (
      !recording.testAttempt ||
      (recording.testAttempt.userId !== BigInt(userId) && req.user?.role !== "admin")
    ) {
      return res.status(403).json({
        success: false,
        error: { code: "FORBIDDEN", message: "You do not have permission to access this recording" },
      });
    }

    return res.json({
      success: true,
      data: {
        feedback: recording.feedback || "No feedback available yet",
        bandScore: recording.bandScore ? Number(recording.bandScore) : null,
      },
    });
  });
}

module.exports = { SpeakingRecordController };
