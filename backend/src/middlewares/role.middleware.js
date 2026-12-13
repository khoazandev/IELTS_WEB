// Role Middleware - Role-based access control

const roleMiddleware = (roles) => {
  return (req, res, next) => {
    if (!req.user?.role) {
      return res.status(401).json({
        success: false,
        error: {
          code: "UNAUTHORIZED",
          message: "Authentication required",
        },
      });
    }

    if (!roles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        error: {
          code: "FORBIDDEN",
          message: "Bạn không có quyền truy cập",
        },
      });
    }

    return next();
  };
};

module.exports = { roleMiddleware };
