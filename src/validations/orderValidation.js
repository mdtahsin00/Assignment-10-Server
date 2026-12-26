import { z } from "zod";

export const createOrderSchema = z.object({
  idempotencyKey: z.string().min(8).max(120),
  customerName: z.string().min(2).max(120),
  contactNumber: z.string().min(6).max(30),
  deliveryAddress: z.string().min(5).max(400),
  paymentMethod: z.enum(["cod", "stripe"]),
});

export const updateOrderStatusSchema = z.object({
  orderStatus: z.enum([
    "pending",
    "confirmed",
    "packed",
    "out_for_delivery",
    "delivered",
    "cancelled",
  ]),
});