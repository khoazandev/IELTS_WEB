// Test Controller - Handle test operations

const prisma = require("../../config/database.config");
const { catchAsync } = require("../../utils/helpers/catch-async.helper");

class TestController {
  // GET /api/tests
  getAllTests = catchAsync(async (req, res, next) => {
    const { level, difficulty, skillId, page = "1", limit = "10" } = req.query;

    const where = { isActive: true };
    if (level || difficulty) where.level = level || difficulty;

    // Filter by skillId - tests that have sections with this skill
    if (skillId !== undefined) {
      const parsedSkillId = Number(skillId);
      if (!Number.isInteger(parsedSkillId) || parsedSkillId <= 0) {
        return res.status(400).json({
          success: false,
          error: { code: "INVALID_QUERY", message: "Invalid skillId" },
        });
      }
      where.testSections = {
        some: {
          skillId: parsedSkillId,
        },
      };
    }

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 10));
    const skip = (pageNum - 1) * limitNum;

    const [tests, total] = await Promise.all([
      prisma.test.findMany({
        where,
        skip,
        take: limitNum,
        include: { testSections: true },
        orderBy: { createdAt: "desc" },
      }),
      prisma.test.count({ where }),
    ]);

    return res.json({
      success: true,
      data: {
        tests,
        pagination: {
          page: pageNum,
          limit: limitNum,
          total,
          totalPages: Math.ceil(total / limitNum),
        },
      },
    });
  });

  // GET /api/tests/:testId
  getTestById = catchAsync(async (req, res, next) => {
    const { testId } = req.params;

    const test = await prisma.test.findUnique({
      where: { id: BigInt(testId) },
      include: {
        testSections: {
          include: {
            passages: true,
            audioFiles: true,
            writingTasks: true,
            questionGroups: {
              include: {
                questions: {
                  include: {
                    questionOptions: {
                      select: { id: true, optionKey: true, content: true },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!test) {
      return res.status(404).json({
        success: false,
        error: { code: "NOT_FOUND", message: "Test not found" },
      });
    }

    return res.json({ success: true, data: test });
  });

  // GET /api/tests/:testId/sections
  getTestSections = catchAsync(async (req, res, next) => {
    const { testId } = req.params;

    const sections = await prisma.testSection.findMany({
      where: { testId: BigInt(testId) },
      include: {
        passages: true,
        audioFiles: true,
        writingTasks: true,
        questionGroups: {
          include: {
            questions: {
              include: {
                questionOptions: {
                  select: { id: true, optionKey: true, content: true },
                },
              },
            },
          },
        },
      },
      orderBy: { sectionIndex: "asc" },
    });

    return res.json({ success: true, data: sections });
  });

  // GET /api/tests/sections/:sectionId/questions
  getSectionQuestions = catchAsync(async (req, res, next) => {
    const { sectionId } = req.params;

    const section = await prisma.testSection.findUnique({
      where: { id: BigInt(sectionId) },
      include: {
        passages: true,
        questionGroups: {
          include: {
            questions: {
              include: {
                questionOptions: {
                  select: { id: true, optionKey: true, content: true },
                },
              },
              orderBy: { questionIndex: "asc" },
            },
          },
        },
      },
    });

    if (!section) {
      return res.status(404).json({
        success: false,
        error: { code: "NOT_FOUND", message: "Section not found" },
      });
    }

    return res.json({ success: true, data: section });
  });

  // POST /api/tests/:testId/start
  startTest = catchAsync(async (req, res, next) => {
    const { testId } = req.params;
    const userId = (req).user?.id;

    if (!userId) {
      return res.status(401).json({
        success: false,
        error: { code: "UNAUTHORIZED", message: "User not authenticated" },
      });
    }

    const test = await prisma.test.findUnique({
      where: { id: BigInt(testId) },
    });

    if (!test) {
      return res.status(404).json({
        success: false,
        error: { code: "NOT_FOUND", message: "Test not found" },
      });
    }

    const attempt = await prisma.testAttempt.create({
      data: {
        userId: BigInt(userId),
        testId: BigInt(testId),
        skillId: 1, // Default skill
        startedAt: new Date(),
        status: "in_progress",
      },
    });

    return res.status(201).json({
      success: true,
      message: "Test started successfully",
      data: {
        attemptId: Number(attempt.id),
        testId: Number(attempt.testId),
        startedAt: attempt.startedAt,
      },
    });
  });

  // GET /api/tests/attempts/:attemptId
  getAttemptResult = catchAsync(async (req, res, next) => {
    const { attemptId } = req.params;
    const userId = (req).user?.id;

    if (!userId) {
      return res.status(401).json({
        success: false,
        error: { code: "UNAUTHORIZED", message: "User not authenticated" },
      });
    }

    const attempt = await prisma.testAttempt.findFirst({
      where: { id: BigInt(attemptId), userId: BigInt(userId) },
      include: {
        test: true,
        questionAttempts: { include: { question: true } },
      },
    });

    if (!attempt) {
      return res.status(404).json({
        success: false,
        error: { code: "NOT_FOUND", message: "Test attempt not found" },
      });
    }

    return res.json({ success: true, data: attempt });
  });

  // POST /api/tests/attempts/:attemptId/answers
  submitAnswer = catchAsync(async (req, res, next) => {
    const { attemptId } = req.params;
    const { questionId, question_id, answer } = req.body;
    const userId = (req).user?.id;

    if (!userId) {
      return res.status(401).json({
        success: false,
        error: { code: "UNAUTHORIZED", message: "User not authenticated" },
      });
    }

    // Support both camelCase and snake_case
    const qId = questionId || question_id;

    // Validate input
    if (!qId || !answer) {
      return res.status(400).json({
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "questionId and answer are required",
        },
      });
    }

    // Verify attempt belongs to user
    const attempt = await prisma.testAttempt.findFirst({
      where: { id: BigInt(attemptId), userId: BigInt(userId) },
    });

    if (!attempt) {
      return res.status(404).json({
        success: false,
        error: { code: "NOT_FOUND", message: "Test attempt not found" },
      });
    }

    if (attempt.status === "completed") {
      return res.status(409).json({
        success: false,
        error: {
          code: "ATTEMPT_COMPLETED",
          message: "Cannot modify answers on a completed test attempt",
        },
      });
    }

    if (!/^\d+$/.test(String(qId))) {
      return res.status(400).json({
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "questionId must be a numeric ID",
        },
      });
    }

    // Check if answer already exists
    const existing = await prisma.questionAttempt.findFirst({
      where: {
        testAttemptId: BigInt(attemptId),
        questionId: BigInt(qId),
      },
    });

    let questionAttempt;
    if (existing) {
      // Update existing answer
      questionAttempt = await prisma.questionAttempt.update({
        where: { id: existing.id },
        data: { userAnswer: answer },
      });
    } else {
      // Create new answer
      questionAttempt = await prisma.questionAttempt.create({
        data: {
          testAttemptId: BigInt(attemptId),
          questionId: BigInt(qId),
          userAnswer: answer,
        },
      });
    }

    return res.json({
      success: true,
      message: "Answer saved successfully",
      data: {
        id: questionAttempt.id.toString(),
        testAttemptId: questionAttempt.testAttemptId.toString(),
        questionId: questionAttempt.questionId.toString(),
        userAnswer: questionAttempt.userAnswer,
        isCorrect: questionAttempt.isCorrect,
        scoreObtained: questionAttempt.scoreObtained?.toString() || null,
      },
    });
  });

  // POST /api/tests/attempts/:attemptId/submit
  submitTest = catchAsync(async (req, res, next) => {
    const { attemptId } = req.params;
    const userId = (req).user?.id;

    if (!userId) {
      return res.status(401).json({
        success: false,
        error: { code: "UNAUTHORIZED", message: "User not authenticated" },
      });
    }

    // Get attempt with all answers
    const attempt = await prisma.testAttempt.findFirst({
      where: { id: BigInt(attemptId), userId: BigInt(userId) },
      include: {
        questionAttempts: {
          include: {
            question: {
              include: {
                questionAnswers: true,
                questionOptions: true,
              },
            },
          },
        },
      },
    });

    if (!attempt) {
      return res.status(404).json({
        success: false,
        error: { code: "NOT_FOUND", message: "Test attempt not found" },
      });
    }

    if (attempt.status === "completed") {
      return res.status(409).json({
        success: false,
        error: {
          code: "ATTEMPT_ALREADY_SUBMITTED",
          message: "Test attempt has already been submitted",
        },
      });
    }

    // Calculate score
    let correctAnswers = 0;
    let totalQuestions = attempt.questionAttempts.length;
    const updates = [];

    for (const qa of attempt.questionAttempts) {
      const normalizedUser = (qa.userAnswer || "").trim().toLowerCase();
      const validAnswers = [
        ...qa.question.questionAnswers.map((a) => a.answerText),
        ...qa.question.questionOptions
          .filter((o) => o.isCorrect)
          .flatMap((o) => [o.optionKey, o.content].filter(Boolean)),
      ].map((v) => String(v).trim().toLowerCase());

      const isCorrect =
        normalizedUser.length > 0 && validAnswers.includes(normalizedUser);
      if (isCorrect) {
        correctAnswers++;
      }
      updates.push(
        prisma.questionAttempt.update({
          where: { id: qa.id },
          data: { isCorrect },
        })
      );
    }

    const score =
      totalQuestions > 0 ? (correctAnswers / totalQuestions) * 100 : 0;

    // Persist question scores and attempt completion
    const [, updatedAttempt] = await Promise.all([
      prisma.$transaction(updates),
      prisma.testAttempt.update({
        where: { id: BigInt(attemptId) },
        data: {
          completedAt: new Date(),
          status: "completed",
          totalScore: score,
        },
      }),
    ]);

    return res.json({
      success: true,
      message: "Test submitted successfully",
      data: {
        attemptId: updatedAttempt.id.toString(),
        score: score,
        correctAnswers,
        totalQuestions,
        completedAt: updatedAttempt.completedAt,
      },
    });
  });
}

module.exports = { TestController };
