import mongoose from "mongoose";

const userSchema = new mongoose.Schema(
  {
    authUserId: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    photoUrl: { type: String, default: "" },
    phone: { type: String, default: "" },
    address: { type: String, default: "" },
    role: {
      type: String,
      enum: ["customer", "store_manager", "admin"],
      default: "customer",
      index: true,
    },
    assignedStoreId: { type: mongoose.Schema.Types.ObjectId, ref: "Store", default: null },
    isBlocked: { type: Boolean, default: false },
  },
  { timestamps: true }
);

export const User = mongoose.model("User", userSchema);