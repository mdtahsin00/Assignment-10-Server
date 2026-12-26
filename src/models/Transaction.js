import mongoose from "mongoose";

const transactionSchema = new mongoose.Schema(
  {
    transactionRef: { type: String, required: true, unique: true, index: true },
    orderId: { type: mongoose.Schema.Types.ObjectId, ref: "Order", required: true, index: true },
    customerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    storeId: { type: mongoose.Schema.Types.ObjectId, ref: "Store", required: true, index: true },
    provider: { type: String, enum: ["cod", "stripe"], required: true },
    providerSessionId: { type: String, default: null },
    providerPaymentId: { type: String, default: null, index: true },
    amount: { type: Number, required: true, min: 0 },
    currency: { type: String, default: "usd" },
    status: {
      type: String,
      enum: ["initiated", "succeeded", "failed", "cancelled"],
      default: "initiated",
      index: true,
    },
    metadata: { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  { timestamps: true }
);

export const Transaction = mongoose.model("Transaction", transactionSchema);