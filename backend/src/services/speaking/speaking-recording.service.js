// Speaking Recording Service - Handle audio recording uploads and orchestration
const prisma = require("../../config/database.config");
const { R2UploadService } = require("../file/r2-upload.service");
const { SpeakingTranscriptionService } = require("./speaking-transcription.service");
const { SpeakingScoringService } = require("./speaking-scoring.service");

class SpeakingRecordingService {
  r2Service;
  transcriptionService;
  scoringService;

  constructor() {
    this.r2Service = new R2UploadService();
    this.transcriptionService = new SpeakingTranscriptionService();
    this.scoringService = new SpeakingScoringService();
  }

  /**
   * Create a new speaking attempt record
   * @param testAttemptId - Parent test attempt ID
   * @param speakingPromptId - Speaking prompt ID (nullable)
   * @returns Created record ID
   */
  async createAttempt(
    testAttemptId,
    speakingPromptId
  ) {
    const record = await prisma.speakingRecord.create({
      data: {
        testAttemptId,
        speakingPromptId,
        audioUrl: "", // Will be updated after upload
        status: "pending",
      },
    });
    return record.id;
  }

  /**
   * Upload audio and process through full AI pipeline
   * Pipeline: Upload → Transcribe → Score → Save
   * @param recordId - Speaking record ID
   * @param audioFile - Uploaded audio file
   * @param userId - User ID for R2 organization
   */
  async uploadAndProcess(
    recordId,
    audioFile,
    userId
  ) {
    // Validate record, ownership, and prompt BEFORE uploading to R2 or spending AI quota
    const record = await prisma.speakingRecord.findUnique({
      where: { id: recordId },
      include: {
        testAttempt: { select: { userId: true } },
        speakingPrompt: { include: { topic: true } },
      },
    });

    if (!record) {
      const err = new Error("Speaking recording not found");
      err.statusCode = 404;
      err.code = "NOT_FOUND";
      throw err;
    }

    if (record.testAttempt.userId !== BigInt(userId)) {
      const err = new Error("You do not have permission to upload to this recording");
      err.statusCode = 403;
      err.code = "FORBIDDEN";
      throw err;
    }

    if (!record.speakingPrompt) {
      const err = new Error("Speaking prompt not found");
      err.statusCode = 400;
      err.code = "PROMPT_NOT_FOUND";
      throw err;
    }

    try {
      // Step 1: Upload to R2
      const audioUrl = await this.r2Service.uploadAudio(audioFile, userId);
      await prisma.speakingRecord.update({
        where: { id: recordId },
        data: { audioUrl, status: "transcribing" },
      });

      // Step 2: Transcribe audio directly from uploaded buffer
      const transcript = await this.transcriptionService.transcribeAudio(
        audioUrl,
        audioFile.buffer,
        audioFile.mimetype
      );
      await prisma.speakingRecord.update({
        where: { id: recordId },
        data: { transcript, status: "scoring" },
      });

      // Step 3: Score using Gemini
      const evaluation = await this.scoringService.evaluateSpeaking(
        transcript,
        record.speakingPrompt.topic.part,
        record.speakingPrompt.questionText
      );

      // Step 4: Save results
      await prisma.speakingRecord.update({
        where: { id: recordId },
        data: {
          bandScore: evaluation.scores.overall,
          scoresJson: evaluation,
          feedback: JSON.stringify(evaluation.feedback),
          status: "completed",
          processedAt: new Date(),
        },
      });
    } catch (error) {
      // Handle errors gracefully without masking the original failure
      try {
        await prisma.speakingRecord.update({
          where: { id: recordId },
          data: {
            status: "failed",
            errorMessage: "Failed to process speaking recording",
          },
        });
      } catch (updateErr) {
        console.error("Failed to persist speaking record error state:", updateErr);
      }
      throw error;
    }
  }

  /**
   * Get recording by ID with all details
   * @param recordingId - Speaking record ID
   * @returns Full record with prompt details
   */
  async getRecordingById(recordingId) {
    return prisma.speakingRecord.findUnique({
      where: { id: recordingId },
      include: {
        testAttempt: { select: { userId: true } },
        speakingPrompt: {
          include: { topic: true },
        },
      },
    });
  }

  /**
   * Get all recordings for a user
   * @param userId - User ID
   * @returns List of user's speaking records
   */
  async getUserRecordings(userId) {
    return prisma.speakingRecord.findMany({
      where: {
        testAttempt: { userId },
      },
      include: {
        speakingPrompt: {
          include: { topic: true },
        },
      },
      orderBy: { recordedAt: "desc" },
    });
  }
}

module.exports = { SpeakingRecordingService };
