// Seeds demo store/categories/products so the Shop page has data to display.
// Idempotent: safe to run repeatedly. Usage: npm run seed
import mongoose from "mongoose";
import { connectDB } from "../src/config/db.js";
import { Store } from "../src/models/Store.js";
import { Category } from "../src/models/Category.js";
import { Product } from "../src/models/Product.js";
import { toSlug } from "../src/utils/slugify.js";

const img = (id) => `https://images.unsplash.com/${id}?auto=format&fit=crop&w=800&q=80`;

const CATEGORIES = [
  { name: "Fruits", description: "Fresh seasonal fruit" },
  { name: "Vegetables", description: "Farm-fresh vegetables" },
  { name: "Dairy & Eggs", description: "Milk, cheese and eggs" },
  { name: "Bakery", description: "Freshly baked every morning" },
  { name: "Pantry", description: "Rice, grains and staples" },
];

const PRODUCTS = [
  {
    name: "Organic Apples", category: "Fruits", unit: "1 kg", price: 3.49, discountPrice: 2.79,
    stock: 40, isFeatured: true, imageUrl: img("photo-1568702846914-96b305d2aaeb"),
    description: "Crisp, sweet organic apples picked at peak freshness from local orchards.",
  },
  {
    name: "Ripe Bananas", category: "Fruits", unit: "1 bunch", price: 1.29, discountPrice: null,
    stock: 60, imageUrl: img("photo-1571771894821-ce9b6c11b08e"),
    description: "Naturally ripened bananas, perfect for smoothies, bowls and snacking.",
  },
  {
    name: "Fresh Tomatoes", category: "Vegetables", unit: "500 g", price: 2.49, discountPrice: 1.99,
    stock: 35, imageUrl: img("photo-1546094096-0df4bcaaa337"),
    description: "Vine-ripened tomatoes bursting with flavour, ideal for salads and sauces.",
  },
  {
    name: "Whole Milk", category: "Dairy & Eggs", unit: "1 L", price: 1.89, discountPrice: null,
    stock: 50, isFeatured: true, imageUrl: img("photo-1550583724-b2692b85b150"),
    description: "Creamy whole milk from local dairy farms, delivered fresh daily.",
  },
  {
    name: "Free-Range Eggs", category: "Dairy & Eggs", unit: "12 pcs", price: 4.99, discountPrice: 4.29,
    stock: 0, imageUrl: img("photo-1582722872445-44dc5f7e3c8f"),
    description: "Farm free-range eggs with rich golden yolks. Restocking soon.",
  },
  {
    name: "Sourdough Bread", category: "Bakery", unit: "400 g loaf", price: 3.99, discountPrice: null,
    stock: 25, imageUrl: img("photo-1509440159596-0249088772ff"),
    description: "Slow-fermented sourdough with a crisp crust and soft, tangy crumb.",
  },
  {
    name: "Basmati Rice", category: "Pantry", unit: "2 kg", price: 6.49, discountPrice: 5.19,
    stock: 45, isFeatured: true, imageUrl: img("photo-1586201375761-83865001e31c"),
    description: "Premium aged basmati rice with a delicate aroma and long fluffy grains.",
  },
  {
    name: "Organic Spinach", category: "Vegetables", unit: "250 g", price: 2.29, discountPrice: null,
    stock: 30, imageUrl: img("photo-1576045057995-568f588f82fb"),
    description: "Tender organic spinach leaves, washed and ready to cook or blend.",
  },
];

async function main() {
  await connectDB();

  const store = await Store.findOneAndUpdate(
    { slug: "greenbasket-fresh-market" },
    {
      name: "GreenBasket Fresh Market",
      slug: "greenbasket-fresh-market",
      address: "House 12, Road 5, Dhanmondi",
      city: "Dhaka",
      phone: "+880 1700-000000",
      deliveryFee: 3.99,
      isActive: true,
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );

  const categoryByName = {};
  for (const c of CATEGORIES) {
    categoryByName[c.name] = await Category.findOneAndUpdate(
      { slug: toSlug(c.name) },
      { ...c, slug: toSlug(c.name), isActive: true },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
  }

  for (const p of PRODUCTS) {
    await Product.findOneAndUpdate(
      { storeId: store._id, slug: toSlug(p.name) },
      {
        ...p,
        categoryId: categoryByName[p.category]._id,
        slug: toSlug(p.name),
        storeId: store._id,
        isActive: true,
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
  }

  const total = await Product.countDocuments({ storeId: store._id, isActive: true });
  console.log(`Seeded store "${store.name}", ${CATEGORIES.length} categories, ${total} products.`);
  await mongoose.disconnect();
}

main().catch(async (err) => {
  console.error("Seed failed:", err);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
