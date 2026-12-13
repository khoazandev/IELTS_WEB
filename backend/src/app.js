// Express App Setup
const crypto = require("crypto");
const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const morgan = require("morgan");
const { appConfig } = require("./config/app.config");
const { errorMiddleware } = require("./middlewares/error.middleware");
const { authMiddleware } = require("./middlewares/auth.middleware");
const { roleMiddleware } = require("./middlewares/role.middleware");
const { rateLimitMiddleware } = require("./middlewares/rate-limit.middleware");
const { DatabaseHealthService } = require("./services/database/health.service");
const { catchAsync } = require("./utils/helpers/catch-async.helper");

// Import routes
const authRoutes = require("./routes/auth.routes");
const userRoutes = require("./routes/user.routes");
const listeningRoutes = require("./routes/listening.routes");
const readingRoutes = require("./routes/reading.routes");
const writingRoutes = require("./routes/writing.routes");
const speakingRoutes = require("./routes/speaking.routes");
const testRoutes = require("./routes/test.routes");
const progressRoutes = require("./routes/progress.routes");
const bookmarkRoutes = require("./routes/bookmark.routes");
const badgeRoutes = require("./routes/badge.routes");
const adminRoutes = require("./routes/admin.routes");

const app = express();

// BigInt serialization fix
(BigInt.prototype).toJSON = function () {
  return this.toString();
};

// Middleware
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: "cross-origin" },
  })
);
app.use(
  cors({
    origin: appConfig.corsOrigin,
    credentials: true,
    methods: ["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "X-Requested-With"],
    exposedHeaders: ["Content-Range", "X-Content-Range"],
    maxAge: 86400, // 24 hours
  })
);
app.use(morgan(appConfig.env === "production" ? "combined" : "dev"));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(rateLimitMiddleware);

// Serve static files (media uploads)
app.use("/uploads", express.static("public/uploads"));

// Health check
app.get(
  "/health",
  catchAsync(async (_req, res) => {
    const dbHealth = await DatabaseHealthService.checkConnection();
    const performance = await DatabaseHealthService.testPerformance();

    res.json({
      status: dbHealth ? "ok" : "degraded",
      timestamp: new Date().toISOString(),
      database: {
        connected: dbHealth,
        performance,
      },
    });
  })
);

// Database metrics endpoint (admin JWT or dedicated METRICS_TOKEN env)
function isValidMetricsToken(req) {
  const expected = process.env.METRICS_TOKEN?.trim();
  if (!expected) return false;

  const headerToken = req.headers["x-metrics-token"];
  const authHeader = req.headers.authorization;
  const bearerToken =
    typeof authHeader === "string" && authHeader.startsWith("Bearer ")
      ? authHeader.slice(7)
      : undefined;
  const provided = typeof headerToken === "string" ? headerToken : bearerToken;
  if (!provided) return false;

  const expectedBuf = Buffer.from(expected, "utf8");
  const providedBuf = Buffer.from(provided, "utf8");
  if (expectedBuf.length !== providedBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

const metricsAuthMiddleware = (req, res, next) => {
  if (isValidMetricsToken(req)) {
    return next();
  }
  return authMiddleware(req, res, (err) => {
    if (err) return next(err);
    return roleMiddleware(["admin"])(req, res, next);
  });
};

app.get(
  "/metrics",
  metricsAuthMiddleware,
  catchAsync(async (_req, res) => {
    const metrics = await DatabaseHealthService.getMetrics();
    res.json(metrics);
  })
);

// API Routes
app.use(`${appConfig.apiPrefix}/auth`, authRoutes);
app.use(`${appConfig.apiPrefix}/users`, userRoutes);
app.use(`${appConfig.apiPrefix}/listening`, listeningRoutes);
app.use(`${appConfig.apiPrefix}/reading`, readingRoutes);
app.use(`${appConfig.apiPrefix}/writing`, writingRoutes);
app.use(`${appConfig.apiPrefix}/speaking`, speakingRoutes);
app.use(`${appConfig.apiPrefix}/tests`, testRoutes);
app.use(`${appConfig.apiPrefix}/progress`, progressRoutes);
app.use(`${appConfig.apiPrefix}/bookmarks`, bookmarkRoutes);
app.use(`${appConfig.apiPrefix}/badges`, badgeRoutes);
app.use(`${appConfig.apiPrefix}/admin`, adminRoutes);

// 404 handler
app.use((req, res) => {
  res.status(404).json({
    success: false,
    error: {
      code: "NOT_FOUND",
      message: `Route ${req.method} ${req.originalUrl} not found`,
    },
  });
});

// Error handling
app.use(errorMiddleware);

module.exports = app;
