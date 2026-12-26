import express from "express";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import path from "path";
import { env } from "./config/env.js";
import { connectDB } from "./config/db.js";
import { createAuth } from "./config/auth.js";
import { corsMiddleware } from "./config/cors.js";
import { apiLimiter } from "./middleware/rateLimitMiddleware.js";
import { errorHandler, notFoundHandler } from "./middleware/errorMiddleware.js";
import { stripeClient } from "./config/stripe.js";
import { handleStripeWebhookEvent } from "./services/paymentService.js";
import apiRouter from "./routes/index.js";

const app = express();

app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));
app.use(corsMiddleware);

// Stripe webhook must receive raw body before express.json()
app.post(
  "/api/payments/stripe/webhook",
  express.raw({ type: "application/json" }),
  async (req, res) => {
    try {
      if (!stripeClient || !env.stripeWebhookSecret) {
        return res.status(503).json({ received: false });
      }
      const sig = req.headers["stripe-signature"];
      const event = stripeClient.webhooks.constructEvent(req.body, sig, env.stripeWebhookSecret);
      await handleStripeWebhookEvent(event);
      return res.status(200).json({ received: true });
    } catch (err) {
      return res.status(400).json({ received: false, message: err.message });
    }
  }
);

app.use(express.json({ limit: "1mb" }));
app.use(cookieParser());
app.use(apiLimiter);
app.use("/uploads", express.static(path.resolve("uploads")));

app.get("/health", (_req, res) => {
  res.json({ success: true, service: "greenbasket-server", status: "ok" });
});

app.use("/api", apiRouter);

app.use(notFoundHandler);
app.use(errorHandler);

async function start() {
  await connectDB();
  app.locals.auth = createAuth();
  app.listen(env.port, () => {
    console.log(`GreenBasket server running on http://localhost:${env.port}`);
  });
}

start().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});