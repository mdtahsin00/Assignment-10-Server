import { z } from "zod";

export const aiChatSchema = z.object({
  message: z.string().min(2).max(1500),
  intent: z
    .enum(["question", "recommend", "weekly_list", "alternative", "meal_ingredients", "units"])
    .optional()
    .default("question"),
  storeId: z.string().optional(),
});