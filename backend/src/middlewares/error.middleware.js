// Error Middleware - Global error handler

const { ZodError } = require("zod");
const { JsonWebTokenError } = require("jsonwebtoken");



const errorMiddleware = (
  err,
  _req,
  res,
  _next
) => {
  // Default error values
  const isProd = process.env.NODE_ENV === "production";
  let statusCode = err.statusCode || err.status || 500;
  let message = err.message || "Internal Server Error";
  let code = err.code || "INTERNAL_ERROR";
  let details = err.details;

  // Handle specific error types
  if (err instanceof ZodError) {
    statusCode = 400;
    code = "VALIDATION_ERROR";
    message = "Invalid request data";
    details = (err.issues || err.errors || []).map(error => ({
      field: error.path.join('.'),
      message: error.message,
    }));
  } else if (err instanceof SyntaxError && err.status === 400 && "body" in err) {
    statusCode = 400;
    code = "INVALID_JSON";
    message = "Malformed JSON in request body";
  } else if (err.name === "MulterError") {
    statusCode = err.code === "LIMIT_FILE_SIZE" ? 413 : 400;
    code = err.code || "UPLOAD_ERROR";
    message = err.message;
  } else if (err instanceof JsonWebTokenError) {
    statusCode = 401;
    code = "INVALID_TOKEN";
    message = "Invalid authentication token";
  } else if (err.name === "PrismaClientValidationError") {
    statusCode = 400;
    code = "VALIDATION_ERROR";
    message = "Invalid query or input data";
  } else if (err.name === "PrismaClientKnownRequestError") {
    // Handle Prisma database errors
    switch ((err).code) {
      case 'P2002':
        statusCode = 409;
        code = "DUPLICATE_ENTRY";
        message = "Resource already exists";
        break;
      case 'P2003':
      case 'P2023':
        statusCode = 400;
        code = "INVALID_REFERENCE";
        message = "Invalid reference or identifier";
        break;
      case 'P2025':
        statusCode = 404;
        code = "NOT_FOUND";
        message = "Resource not found";
        break;
      default:
        statusCode = 500;
        code = "DATABASE_ERROR";
        message = "Database operation failed";
    }
  }

  // Always log server errors; log all errors in development
  if (statusCode >= 500 || process.env.NODE_ENV === "development") {
    console.error("Error details:", {
      message: err.message,
      stack: err.stack,
      code: err.code,
      statusCode,
    });
  }

  // Mask internal error messages in production
  if (isProd && statusCode >= 500) {
    message = "Internal Server Error";
  }

  // Send standardized error response
  const errorResponse = {
    success: false,
    error: {
      code,
      message,
    },
  };

  // Include details in development or if explicitly provided on 4xx errors
  if (details || process.env.NODE_ENV === "development") {
    errorResponse.error.details = details || err.stack;
  }

  res.status(statusCode).json(errorResponse);
};

module.exports = { errorMiddleware };
