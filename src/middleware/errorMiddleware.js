import { env } from "../config/env.js";

export function notFoundHandler(req, res) {
  res.status(404).json({
    success: false,
    code: "NOT_FOUND",
    message: `Route ${req.method} ${req.originalUrl} not found`,
  });
}

export function errorHandler(err, _req, res, _next) {
  let statusCode = err.statusCode || 500;
  let code = err.code || "INTERNAL_ERROR";
  let message = err.message || "Internal server error";

  if (err.name === "CastError") {
    statusCode = 400;
    code = "INVALID_ID";
    message = "Invalid resource identifier";
  }

  if (err.code === 11000) {
    statusCode = 409;
    code = "DUPLICATE_KEY";
    message = "A record with this unique value already exists";
  }

  const response = { success: false, code, message };
  if (err.details) response.details = err.details;
  if (env.nodeEnv !== "production") response.stack = err.stack;

  res.status(statusCode).json(response);
}