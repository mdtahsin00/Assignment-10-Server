import mongoose from "mongoose";
import { env } from "./env.js";

let memoryServer = null;
let connectionPromise = globalThis.__mongooseConnectionPromise || null;

export async function connectDB() {
  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }

  if (connectionPromise) {
    return connectionPromise;
  }

  mongoose.set("strictQuery", true);

  let uri = env.mongodbUri;
  const isPlaceholder =
    !uri || uri.includes("<user>") || uri.includes("<password>");

  // Dev-only fallback: the shipped .env contains a placeholder Atlas URI,
  // which can never connect. Spin up an in-memory MongoDB so the server
  // still runs locally. Data is lost on restart — set a real
  // MONGODB_URI in .env to persist it.
  if (isPlaceholder && env.nodeEnv !== "production" && !env.isVercel) {
    const { MongoMemoryServer } = await import("mongodb-memory-server");
    // Pin 7.0.x: MongoDB 8.x binaries need Windows 11 API sets
    // (api-ms-win-core-heap-l2-1-0.dll etc.) and fail to launch on Windows 10.
    memoryServer = await MongoMemoryServer.create({
      binary: { version: "7.0.14" },
    });
    uri = memoryServer.getUri("greenbasket");
    console.warn(
      "[db] MONGODB_URI is still a placeholder — using in-memory MongoDB (data will be lost on restart)."
    );
  }

  connectionPromise = mongoose
    .connect(uri, {
      autoIndex: env.nodeEnv !== "production",
      serverSelectionTimeoutMS: 15000,
    })
    .then((conn) => {
      console.log(`MongoDB connected (database: ${mongoose.connection.name})`);
      return conn;
    })
    .catch((err) => {
      connectionPromise = null;
      globalThis.__mongooseConnectionPromise = null;
      throw err;
    });

  globalThis.__mongooseConnectionPromise = connectionPromise;
  return connectionPromise;
}
