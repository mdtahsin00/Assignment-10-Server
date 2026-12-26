import { z } from "zod";

export const passwordSchema = z
  .string()
  .min(6, "Password must be at least 6 characters")
  .regex(/[A-Z]/, "Password must include at least one uppercase letter")
  .regex(/[a-z]/, "Password must include at least one lowercase letter");

export const registerSchema = z.object({
  name: z.string().min(2).max(80),
  email: z.string().email(),
  image: z.string().url().optional().or(z.literal("")),
  password: passwordSchema,
  // Explicitly reject "admin" at schema level; never trust client role blindly
  role: z.enum(["customer", "manager"]).default("customer"),
});