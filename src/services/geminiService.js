import { geminiClient } from "../config/gemini.js";
import { env } from "../config/env.js";
import { Product } from "../models/Product.js";
import { AppError } from "../utils/appError.js";

export async function askGroceryAssistant({ message, intent, storeId }) {
  if (!geminiClient) {
    throw new AppError("Gemini AI is not configured on the server", 503, "AI_UNCONFIGURED");
  }

  const filter = { isActive: true };
  if (storeId) filter.storeId = storeId;

  const catalog = await Product.find(filter)
    .select("name unit price discountPrice stock categoryId storeId")
    .populate("categoryId", "name")
    .limit(40)
    .lean();

  const groundedCatalog = catalog.map((p) => ({
    id: String(p._id),
    name: p.name,
    category: p.categoryId?.name || "General",
    unit: p.unit,
    regularPrice: p.price,
    discountPrice: p.discountPrice,
    stock: p.stock,
    inStock: p.stock > 0,
  }));

  const systemInstruction = [
    "You are the GreenBasket AI Grocery Assistant.",
    "STRICT GROUNDING RULE: Only cite product names, prices, discounts, units, and stock availability that appear in the provided CATALOG_CONTEXT JSON.",
    "Never invent prices, discounts, or stock counts. If an item is not in CATALOG_CONTEXT, say so clearly and suggest grounded alternatives from the catalog.",
    `User intent: ${intent}.`,
  ].join(" ");

  const response = await geminiClient.models.generateContent({
    model: env.geminiModel,
    contents: [
      {
        role: "user",
        parts: [
          { text: `CATALOG_CONTEXT: ${JSON.stringify(groundedCatalog)}` },
          { text: `USER_QUESTION: ${message}` },
        ],
      },
    ],
    config: {
      systemInstruction,
      temperature: 0.3,
    },
  });

  return {
    reply: response.text || "I couldn't generate a response right now.",
    referencedProductsCount: groundedCatalog.length,
  };
}