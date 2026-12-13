// Rate Limit Middleware - Enhanced rate limiting for API endpoints
const { rateLimit } = require("express-rate-limit");

// Rate limit configurations for different endpoint types
const rateLimitConfigs = {
  login: {
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 5, // Stricter limit for failed login attempts
    message: {
      success: false,
      error: {
        code: "AUTH_RATE_LIMIT_EXCEEDED",
        message: "Too many login attempts, please try again later.",
      },
    },
    standardHeaders: true,
    legacyHeaders: false,
    skipSuccessfulRequests: true,
  },
  auth: {
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 5, // Stricter limit for registration & password reset
    message: {
      success: false,
      error: {
        code: "AUTH_RATE_LIMIT_EXCEEDED",
        message: "Too many authentication attempts, please try again later.",
      },
    },
    standardHeaders: true,
    legacyHeaders: false,
    skipSuccessfulRequests: false,
  },
  general: {
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 100, // General API limit
    message: {
      success: false,
      error: {
        code: "RATE_LIMIT_EXCEEDED",
        message: "Too many requests, please try again later.",
      },
    },
    standardHeaders: true,
    legacyHeaders: false,
    skipSuccessfulRequests: false,
  },
  upload: {
    windowMs: 60 * 60 * 1000, // 1 hour
    max: 10, // Stricter limit for file uploads and AI evaluations
    message: {
      success: false,
      error: {
        code: "UPLOAD_RATE_LIMIT_EXCEEDED",
        message: "Too many upload attempts, please try again later.",
      },
    },
    standardHeaders: true,
    legacyHeaders: false,
    skipSuccessfulRequests: false,
  },
};

const loginRateLimit = rateLimit(rateLimitConfigs.login);
const authRateLimit = rateLimit(rateLimitConfigs.auth);
const generalRateLimit = rateLimit(rateLimitConfigs.general);
const uploadRateLimit = rateLimit(rateLimitConfigs.upload);

// Custom rate limiter that checks endpoint path
const rateLimitMiddleware = (req, res, next) => {
  const path = req.path.toLowerCase();

  // Apply different limits based on endpoint
  if (path.endsWith("/auth/login")) {
    return loginRateLimit(req, res, next);
  } else if (
    path.endsWith("/auth/register") ||
    path.endsWith("/auth/forgot-password") ||
    path.endsWith("/auth/reset-password")
  ) {
    return authRateLimit(req, res, next);
  } else if (
    path.includes("/upload") ||
    path.includes("/submit") ||
    path.includes("/evaluate")
  ) {
    return uploadRateLimit(req, res, next);
  } else {
    return generalRateLimit(req, res, next);
  }
};

// Export individual limiters and configs for specific use cases & testing
module.exports = {
  loginRateLimit,
  authRateLimit,
  generalRateLimit,
  uploadRateLimit,
  rateLimitConfigs,
  rateLimitMiddleware,
};
