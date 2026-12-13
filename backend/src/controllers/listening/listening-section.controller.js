// Listening Section Controller - Get listening section details

const prisma = require("../../config/database.config");
const { catchAsync } = require("../../utils/helpers/catch-async.helper");

class ListeningSectionController {
  // GET /api/listening/sections/:sectionId
  getSectionById = catchAsync(async (req, res, next) => {
    const { sectionId } = req.params;

    const section = await prisma.testSection.findFirst({
      where: {
        id: BigInt(sectionId),
      },
      include: {
        questionGroups: {
          include: {
            questions: true,
          },
        },
      },
    });

    if (!section) {
      return res.status(404).json({
        success: false,
        error: { code: "NOT_FOUND", message: "Không tìm thấy section" },
      });
    }

    return res.json({
      success: true,
      data: {
        id: Number(section.id),
        title: section.title,
        instructions: section.instructions,
        sectionIndex: section.sectionIndex,
        questionGroups: section.questionGroups.map((qg) => ({
          id: Number(qg.id),
          groupTitle: qg.groupTitle,
          questions: qg.questions.map((q) => ({
            id: Number(q.id),
            questionType: q.questionType,
            prompt: q.prompt,
            questionIndex: q.questionIndex,
          })),
        })),
      },
    });
  });

  // POST /api/listening/attempts/start
  startAttempt = catchAsync(async (req, res, next) => {
    if (!req.user?.id) {
      return res.status(401).json({
        success: false,
        error: { code: "UNAUTHORIZED", message: "User not authenticated" },
      });
    }
    const userId = BigInt(req.user.id);
    const { testId } = req.body;

    if (!testId || !/^\d+$/.test(String(testId))) {
      return res.status(400).json({
        success: false,
        error: { code: "VALIDATION_ERROR", message: "Valid numeric testId is required" },
      });
    }

    const attempt = await prisma.testAttempt.create({
      data: {
        userId,
        testId: BigInt(testId),
        skillId: 1, // 1 for listening
        status: "in_progress",
        startedAt: new Date(),
      },
    });

    return res.status(201).json({
      success: true,
      message: "Bắt đầu làm bài listening",
      data: {
        attemptId: Number(attempt.id),
        startedAt: attempt.startedAt,
      },
    });
  });

  // POST /api/listening/attempts/:attemptId/submit
  submitAttempt = catchAsync(async (req, res, next) => {
    if (!req.user?.id) {
      return res.status(401).json({
        success: false,
        error: { code: "UNAUTHORIZED", message: "User not authenticated" },
      });
    }
    const { attemptId } = req.params;
    if (!/^\d+$/.test(attemptId)) {
      return res.status(400).json({
        success: false,
        error: { code: "INVALID_PARAMS", message: "Invalid attempt ID" },
      });
    }

    const existing = await prisma.testAttempt.findFirst({
      where: { id: BigInt(attemptId), userId: BigInt(req.user.id) },
    });

    if (!existing) {
      return res.status(404).json({
        success: false,
        error: { code: "NOT_FOUND", message: "Không tìm thấy attempt" },
      });
    }

    // Update attempt status
    const attempt = await prisma.testAttempt.update({
      where: { id: existing.id },
      data: {
        status: "completed",
        completedAt: new Date(),
      },
    });

    return res.json({
      success: true,
      message: "Nộp bài thành công",
      data: {
        attemptId: Number(attempt.id),
        completedAt: attempt.completedAt,
      },
    });
  });

  // GET /api/listening/attempts/:attemptId/result
  getResult = catchAsync(async (req, res, next) => {
    if (!req.user?.id) {
      return res.status(401).json({
        success: false,
        error: { code: "UNAUTHORIZED", message: "User not authenticated" },
      });
    }
    const { attemptId } = req.params;
    if (!/^\d+$/.test(attemptId)) {
      return res.status(400).json({
        success: false,
        error: { code: "INVALID_PARAMS", message: "Invalid attempt ID" },
      });
    }

    const attempt = await prisma.testAttempt.findFirst({
      where: { id: BigInt(attemptId), userId: BigInt(req.user.id) },
    });

    if (!attempt) {
      return res.status(404).json({
        success: false,
        error: { code: "NOT_FOUND", message: "Không tìm thấy attempt" },
      });
    }

    return res.json({
      success: true,
      data: {
        attemptId: Number(attempt.id),
        status: attempt.status,
        score: attempt.totalScore ? Number(attempt.totalScore) : null,
        startedAt: attempt.startedAt,
        completedAt: attempt.completedAt,
      },
    });
  });
}

module.exports = { ListeningSectionController };
