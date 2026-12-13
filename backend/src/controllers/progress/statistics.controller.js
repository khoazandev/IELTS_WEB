// Statistics Controller - Handle overall statistics

const prisma = require("../../config/database.config");
const { catchAsync } = require("../../utils/helpers/catch-async.helper");

class StatisticsController {
  // GET /api/progress/statistics
  getStatistics = catchAsync(async (req, res, next) => {
    if (!req.user?.id) {
      return res.status(401).json({
        success: false,
        error: { code: "UNAUTHORIZED", message: "User not authenticated" },
      });
    }
    const userId = BigInt(req.user.id);

    const [totalAttempts, completedAttempts] = await Promise.all([
      prisma.testAttempt.count({ where: { userId } }),
      prisma.testAttempt.count({ where: { userId, status: "completed" } }),
    ]);

    return res.json({
      success: true,
      data: {
        totalAttempts,
        completedAttempts,
        averageScore: 0,
        studyStreak: 0,
      },
    });
  });
}

module.exports = { StatisticsController };
