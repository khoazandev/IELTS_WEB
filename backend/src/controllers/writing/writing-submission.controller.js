// Writing Submission Controller - Handle writing submissions with AI evaluation

const prisma = require("../../config/database.config");
const { WritingScoringService } = require("../../services/writing/writing-scoring.service");
const { catchAsync } = require("../../utils/helpers/catch-async.helper");

class WritingSubmissionController {
  scoringService;

  constructor() {
    this.scoringService = new WritingScoringService();
  }

  // POST /api/writing/submissions/submit
  submitWriting = catchAsync(async (req, res, next) => {
    const { testAttemptId, writingTaskId, content } = req.body;
    const userId = req.user?.id;

    if (!userId) {
      return res.status(401).json({
        success: false,
        error: { code: "UNAUTHORIZED", message: "User not authenticated" },
      });
    }

    if (
      !testAttemptId ||
      !/^\d+$/.test(String(testAttemptId)) ||
      !writingTaskId ||
      !/^\d+$/.test(String(writingTaskId)) ||
      typeof content !== "string" ||
      content.trim().length === 0
    ) {
      return res.status(400).json({
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "Valid testAttemptId, writingTaskId, and non-empty content are required",
        },
      });
    }

    // Verify attempt belongs to authenticated user
    const attempt = await prisma.testAttempt.findFirst({
      where: {
        id: BigInt(testAttemptId),
        userId: BigInt(userId),
      },
      select: { id: true },
    });

    if (!attempt) {
      return res.status(404).json({
        success: false,
        error: { code: "NOT_FOUND", message: "Test attempt not found" },
      });
    }

    const submission = await prisma.writingSubmission.create({
      data: {
        testAttemptId: BigInt(testAttemptId),
        writingTaskId: BigInt(writingTaskId),
        content,
      },
    });

    // Trigger AI evaluation asynchronously (don't await)
    this.evaluateSubmissionAsync(
      submission.id,
      content,
      BigInt(writingTaskId)
    ).catch((error) => {
      console.error("❌ AI evaluation failed:", error.message);
    });

    return res.status(201).json({
      success: true,
      message: "Writing submitted successfully. AI evaluation in progress...",
      data: {
        submissionId: Number(submission.id),
      },
    });
  });

  /**
   * Evaluate submission asynchronously
   * @*/
  async evaluateSubmissionAsync(
    submissionId,
    content,
    writingTaskId
  ) {
    try {
      console.log(`🤖 Starting AI evaluation for submission ${submissionId}...`);

      // Get task details
      const task = await prisma.writingTask.findUnique({
        where: { id: writingTaskId },
      });

      if (!task) {
        throw new Error("Writing task not found");
      }

      // Determine task type from taskType field
      const taskType = task.taskType.toLowerCase().includes("2")
        ? "task2"
        : "task1";

      // Call AI evaluation
      const evaluation = await this.scoringService.evaluateWriting(
        content,
        taskType,
        task.prompt
      );

      // Update submission with results
      await prisma.writingSubmission.update({
        where: { id: submissionId },
        data: {
          bandScore: evaluation.scores.overall,
          feedback: JSON.stringify(evaluation),
        },
      });

      console.log(
        `✅ AI evaluation completed for submission ${submissionId}. Band: ${evaluation.scores.overall}`
      );
    } catch (error) {
      console.error(
        `❌ AI evaluation failed for submission ${submissionId}:`,
        error.message
      );
      
      // Update submission with sanitized error status (avoid exposing internal error details)
      try {
        await prisma.writingSubmission.update({
          where: { id: submissionId },
          data: {
            feedback: JSON.stringify({
              error: "AI evaluation failed. Please try again or contact support.",
            }),
          },
        });
      } catch (updateErr) {
        console.error("Failed to save writing evaluation error state:", updateErr.message);
      }
    }
  }

  // GET /api/writing/submissions/:submissionId
  getSubmission = catchAsync(async (req, res, next) => {
    const { submissionId } = req.params;
    const userId = req.user?.id;

    const submission = await prisma.writingSubmission.findUnique({
      where: { id: BigInt(submissionId) },
      include: { testAttempt: { select: { userId: true } } },
    });

    if (
      !submission ||
      (userId && submission.testAttempt?.userId !== BigInt(userId) && req.user?.role !== "admin")
    ) {
      return res.status(404).json({
        success: false,
        error: { code: "NOT_FOUND", message: "Submission not found" },
      });
    }

    return res.json({
      success: true,
      data: {
        id: Number(submission.id),
        content: submission.content,
        submittedAt: submission.submittedAt,
        bandScore: submission.bandScore
          ? Number(submission.bandScore)
          : null,
      },
    });
  });

  // GET /api/writing/submissions/:submissionId/feedback
  getFeedback = catchAsync(async (req, res, next) => {
    const { submissionId } = req.params;
    const userId = req.user?.id;

    const submission = await prisma.writingSubmission.findUnique({
      where: { id: BigInt(submissionId) },
      include: { testAttempt: { select: { userId: true } } },
    });

    if (
      !submission ||
      (userId && submission.testAttempt?.userId !== BigInt(userId) && req.user?.role !== "admin")
    ) {
      return res.status(404).json({
        success: false,
        error: { code: "NOT_FOUND", message: "Submission not found" },
      });
    }

    // Parse feedback if it exists
    let feedback = null;
    if (submission.feedback) {
      try {
        feedback = JSON.parse(submission.feedback);
      } catch {
        feedback = { note: submission.feedback };
      }
    }

    return res.json({
      success: true,
      data: {
        feedback: feedback || "Evaluation in progress...",
        bandScore: submission.bandScore
          ? Number(submission.bandScore)
          : null,
      },
    });
  });

  // POST /api/writing/submissions/:submissionId/evaluate
  // Manually trigger AI evaluation for existing submission
  triggerEvaluation = catchAsync(async (req, res, next) => {
    const { submissionId } = req.params;
    const userId = req.user?.id;

    const submission = await prisma.writingSubmission.findUnique({
      where: { id: BigInt(submissionId) },
      include: { testAttempt: { select: { userId: true } } },
    });

    if (
      !submission ||
      (userId && submission.testAttempt?.userId !== BigInt(userId) && req.user?.role !== "admin")
    ) {
      return res.status(404).json({
        success: false,
        error: { code: "NOT_FOUND", message: "Submission not found" },
      });
    }

    // Check if already evaluated
    if (submission.bandScore) {
      return res.json({
        success: true,
        message: "Already evaluated",
        data: {
          bandScore: Number(submission.bandScore),
        },
      });
    }

    // Trigger evaluation async
    this.evaluateSubmissionAsync(
      submission.id,
      submission.content,
      submission.writingTaskId
    ).catch((error) => {
      console.error("❌ Manual evaluation failed:", error.message);
    });

    return res.json({
      success: true,
      message: "AI evaluation triggered. Poll /feedback endpoint for results.",
      data: {
        submissionId: Number(submission.id),
      },
    });
  });
}

module.exports = { WritingSubmissionController };
