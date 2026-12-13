// Skill Progress Controller - Handle skill-specific progress

const prisma = require("../../config/database.config");
const { catchAsync } = require("../../utils/helpers/catch-async.helper");

class SkillProgressController {
  // GET /api/progress/overview
  getOverview = catchAsync(async (req, res, next) => {
    if (!req.user?.id) {
      return res.status(401).json({
        success: false,
        error: { code: "UNAUTHORIZED", message: "User not authenticated" },
      });
    }
    const userId = BigInt(req.user.id);

    const [attempts, totalAttempts] = await Promise.all([
      prisma.testAttempt.findMany({
        where: { userId },
        include: { test: true },
        orderBy: { startedAt: "desc" },
        take: 10,
      }),
      prisma.testAttempt.count({ where: { userId } }),
    ]);

    return res.json({
      success: true,
      data: {
        totalAttempts,
        recentAttempts: attempts.map((a) => ({
          id: Number(a.id),
          testTitle: a.test.title,
          score: a.totalScore,
          completedAt: a.completedAt,
        })),
      },
    });
  });

  // GET /api/progress/skills/:skillId
  getSkillProgress = catchAsync(async (req, res, next) => {
    const { skillId } = req.params;

    return res.json({
      success: true,
      data: {
        skillId,
        progress: 0,
        message: "Feature coming soon",
      },
    });
  });
}

module.exports = { SkillProgressController };
