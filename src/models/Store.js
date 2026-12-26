import mongoose from "mongoose";

const storeSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, index: true },
    description: { type: String, default: "" },
    address: { type: String, required: true },
    city: { type: String, required: true },
    phone: { type: String, default: "" },
    bannerUrl: { type: String, default: "" },
    managerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null, index: true },
    deliveryFee: { type: Number, default: 3.99, min: 0 },
    isActive: { type: Boolean, default: true, index: true },
  },
  { timestamps: true }
);

export const Store = mongoose.model("Store", storeSchema);