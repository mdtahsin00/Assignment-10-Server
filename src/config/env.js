import dotenv from "dotenv";

dotenv.config();

const required = ["MONGODB_URI", "BETTER_AUTH_SECRET"];
for (const key of required) {
  if (!process.env[key]) {
    throw new Error(`Missing required environment variable: ${key}`);
  }
}

// Strip a trailing slash after the database name (e.g. "/greenbasket/?ssl=…").
// The MongoDB driver treats that as part of the db name ("greenbasket/"),
// which makes every query fail with InvalidNamespace.
function normalizeMongoUri(uri) {
  return typeof uri === "string" ? uri.replace(/\/(\?|$)/, "$1") : uri;
}

export const env = {
  nodeEnv: process.env.NODE_ENV || "development",
  port: Number(process.env.PORT || 5000),
  mongodbUri: normalizeMongoUri(process.env.MONGODB_URI),
  betterAuthSecret: process.env.BETTER_AUTH_SECRET,
  betterAuthUrl: process.env.BETTER_AUTH_URL || "http://localhost:5000",
  clientUrl: process.env.CLIENT_URL || "http://localhost:3000",
  trustedOrigins: (process.env.TRUSTED_ORIGINS || "http://localhost:3000")
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean),
  googleClientId: process.env.GOOGLE_CLIENT_ID || "",
  googleClientSecret: process.env.GOOGLE_CLIENT_SECRET || "",
  stripeSecretKey: process.env.STRIPE_SECRET_KEY || "",
  stripeWebhookSecret: process.env.STRIPE_WEBHOOK_SECRET || "",
  geminiApiKey: process.env.GEMINI_API_KEY || "",
  geminiModel: process.env.GEMINI_MODEL || "gemini-2.5-flash",
  maxUploadBytes: Number(process.env.MAX_UPLOAD_SIZE_MB || 5) * 1024 * 1024,
};