import { z } from "zod";

export const createProductSchema = z.object({
  categoryId: z.string().min(1),
  name: z.string().min(2).max(160),
  description: z.string().max(2000).optional().default(""),
  imageUrl: z.string().url().optional().or(z.literal("")),
  unit: z.string().min(1).max(40),
  price: z.number().positive(),
  discountPrice: z.number().nonnegative().nullable().optional(),
  stock: z.number().int().min(0),
  isFeatured: z.boolean().optional().default(false),
});

export const updateProductSchema = createProductSchema.partial().extend({
  isActive: z.boolean().optional(),
});