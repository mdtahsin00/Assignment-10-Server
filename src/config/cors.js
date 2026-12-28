import cors from "cors";
import { env } from "./env.js";
import { AppError } from "../utils/appError.js";

export const corsMiddleware = cors({
  origin(origin, callback) {
    const normalized = origin ? origin.replace(/\/+$/, "") : origin;
    if (!normalized || env.trustedOrigins.includes(normalized)) {
      return callback(null, true);
    }
    return callback(new AppError("Not allowed by CORS", 403, "CORS_NOT_ALLOWED"));
  },
  credentials: true,
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
});