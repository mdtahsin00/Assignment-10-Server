import { betterAuth } from "better-auth";
import { mongodbAdapter } from "better-auth/adapters/mongodb";
import mongoose from "mongoose";
import { env } from "./env.js";

export function createAuth() {
  const db = mongoose.connection.db;

  return betterAuth({
    secret: env.betterAuthSecret,
    baseURL: env.betterAuthUrl,
    basePath: "/api/auth",
    trustedOrigins: env.trustedOrigins,
    database: mongodbAdapter(db),
    emailAndPassword: {
      enabled: true,
      // Without sendResetPassword, /request-password-reset is disabled and the
      // client's Forgot Password page can never work. This logs the link for
      // local development — plug in a real email provider (Resend/SMTP/…)
    // before using password reset in production.
      sendResetPassword: async ({ user, url }) => {
        console.log(`[auth] Password reset requested for ${user.email}: ${url}`);
      },
    },
    socialProviders:
      env.googleClientId && env.googleClientSecret
        ? {
            google: {
              clientId: env.googleClientId,
              clientSecret: env.googleClientSecret,
            },
          }
        : {},
    user: {
      additionalFields: {
        role: {
          type: "string",
          required: false,
          defaultValue: "customer",
          input: true,
        },
        photoUrl: {
          type: "string",
          required: false,
          defaultValue: "",
          input: true,
        },
        assignedStoreId: {
          type: "string",
          required: false,
          defaultValue: null,
          input: false,
        },
      },
    },
    advanced: {
      cookiePrefix: "greenbasket",
      defaultCookieAttributes: {
        httpOnly: true,
        sameSite: env.nodeEnv === "production" || env.isVercel ? "none" : "lax",
        secure: env.nodeEnv === "production" || env.isVercel,
        path: "/",
      },
    },
  });
}