import { GoogleGenAI } from "@google/genai";
import { Product } from "../models/Product.js";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

export async function askGroceryAssistant(message) {
  const keywords = message
    .replace(/[^\w\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2)
    .slice(0, 5)
    .join(" ");

  const query = keywords
    ? { $text: { $search: keywords }, isAvailable: true }
    : { isAvailable: true };

  const catalogue = await Product.find(query)
    .populate("storeId", "storeName")
    .select("name slug category unit regularPrice discountPrice stock storeId")
    .limit(12)
    .lean();

  const groundedContext = catalogue.map((p) => ({
    id: String(p._id),
    name: p.name,
    slug: p.slug,
    category: p.category,
    storeName: p.storeId?.storeName || "GreenBasket Store",
    unit: p.unit,
    regularPrice: p.regularPrice,
    discountPrice: p.discountPrice,
    stock: p.stock,
    inStock: p.stock > 0,
  }));

  const systemInstruction = [
    "You are the GreenBasket AI Grocery Shopping Assistant.",
    "Answer grocery, meal-planning, unit, and substitution questions concisely.",
    "STRICT GROUNDING RULE: Only recommend products present in CATALOGUE_JSON.",
    "Never invent prices, discounts, stock counts, or product names.",
    "If an item is missing or out of stock, say so and suggest the closest in-stock alternative from CATALOGUE_JSON.",
    `CATALOGUE_JSON: ${JSON.stringify(groundedContext)}`,
  ].join("\n");

  const response = await ai.models.generateContent({
    model: process.env.GEMINI_MODEL || "gemini-3.5-flash-lite",
    contents: message,
    config: { systemInstruction, temperature: 0.3 },
  });

  return {
    reply: response.text || "I could not generate a response right now.",
    recommendations: groundedContext.slice(0, 4),
  };
}