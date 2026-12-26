import { AppError } from "../utils/appError.js";

export function requireRole(...allowedRoles) {
  return (req, _res, next) => {
    if (!req.user) {
      return next(new AppError("Authentication required", 401, "UNAUTHORIZED"));
    }
    if (!allowedRoles.includes(req.user.role)) {
      return next(new AppError("Forbidden: insufficient role permissions", 403, "FORBIDDEN"));
    }
    return next();
  };
}