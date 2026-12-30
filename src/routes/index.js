import { Router } from "express";
import { toNodeHandler } from "better-auth/node";
import { authLimiter } from "../middleware/rateLimitMiddleware.js";
import { requireAuth } from "../middleware/authMiddleware.js";
import { requireRole } from "../middleware/roleMiddleware.js";
import { attachManagerStore } from "../middleware/storeScopeMiddleware.js";
import { Product } from "../models/Product.js";
import { Category } from "../models/Category.js";
import { Store } from "../models/Store.js";
import { Cart } from "../models/Cart.js";
import { Order } from "../models/Order.js";
import { Transaction } from "../models/Transaction.js";
import { User } from "../models/User.js";
import { validate } from "../middleware/validateMiddleware.js";
import { createProductSchema, updateProductSchema } from "../validations/productValidation.js";
import { createOrderSchema, updateOrderStatusSchema } from "../validations/orderValidation.js";
import { aiChatSchema } from "../validations/aiValidation.js";
import { placeOrderFromCart, cancelOrder } from "../services/orderService.js";
import { initializeStripePayment, verifyStripeSession } from "../services/paymentService.js";
import {
  getAdminOverview,
  getManagerOverview,
  getCustomerOverview,
} from "../services/dashboardService.js";
import { askGroceryAssistant } from "../services/geminiService.js";
import { sendSuccess } from "../utils/apiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { AppError } from "../utils/appError.js";
import { toSlug } from "../utils/slugify.js";
import fs from "fs";
import multer from "multer";
import path from "path";
import { env } from "../config/env.js";

const router = Router();

// /api/auth (Better Auth handler + guard against public admin self-registration)
router.all(
  "/auth/*",
  (req, res, next) => {
    // Do not apply strict brute-force limit to read-only session checks.
    if (req.method === "GET" && req.path === "/auth/get-session") {
      return next();
    }
    return authLimiter(req, res, next);
  },
  async (req, res, next) => {
    if (req.method === "POST" && req.path.includes("sign-up") && req.body?.role === "admin") {
      return next(new AppError("Public registration as Admin is forbidden", 403, "ADMIN_SELF_SIGNUP"));
    }
    const handler = toNodeHandler(req.app.locals.auth);
    return handler(req, res);
  }
);

// /api/users
router.get(
  "/users/me",
  requireAuth,
  asyncHandler(async (req, res) => sendSuccess(res, { data: req.user }))
);
router.patch(
  "/users/me",
  requireAuth,
  asyncHandler(async (req, res) => {
    const allowed = ["name", "photoUrl", "phone", "address"];
    for (const k of allowed) {
      if (req.body[k] !== undefined) req.user[k] = req.body[k];
    }
    await req.user.save();
    return sendSuccess(res, { message: "Profile updated", data: req.user });
  })
);

// /api/stores
router.get(
  "/stores",
  asyncHandler(async (_req, res) => {
    const stores = await Store.find({ isActive: true }).populate("managerId", "name email");
    return sendSuccess(res, { data: stores });
  })
);
router.post(
  "/stores",
  requireAuth,
  requireRole("admin"),
  asyncHandler(async (req, res) => {
    const store = await Store.create({ ...req.body, slug: toSlug(req.body.name) });
    if (req.body.managerId) {
      await User.findByIdAndUpdate(req.body.managerId, {
        role: "store_manager",
        assignedStoreId: store._id,
      });
    }
    return sendSuccess(res, { statusCode: 201, message: "Store created", data: store });
  })
);

// /api/categories
router.get(
  "/categories",
  asyncHandler(async (_req, res) => {
    const categories = await Category.find({ isActive: true }).sort({ name: 1 });
    return sendSuccess(res, { data: categories });
  })
);
router.post(
  "/categories",
  requireAuth,
  requireRole("admin"),
  asyncHandler(async (req, res) => {
    const category = await Category.create({ ...req.body, slug: toSlug(req.body.name) });
    return sendSuccess(res, { statusCode: 201, message: "Category created", data: category });
  })
);

// /api/products (Search, filter, sort, pagination)
router.get(
  "/products",
  asyncHandler(async (req, res) => {
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(50, Math.max(1, Number(req.query.limit || 12)));
    const filter = { isActive: true };

    if (req.query.q) filter.$text = { $search: String(req.query.q) };
    if (req.query.categoryId) filter.categoryId = req.query.categoryId;
    if (req.query.storeId) filter.storeId = req.query.storeId;
    if (req.query.featured === "true") filter.isFeatured = true;
    if (req.query.inStock === "true") filter.stock = { $gt: 0 };
    if (req.query.minPrice || req.query.maxPrice) {
      filter.price = {};
      if (req.query.minPrice) filter.price.$gte = Number(req.query.minPrice);
      if (req.query.maxPrice) filter.price.$lte = Number(req.query.maxPrice);
    }

    const sortMap = {
      price_asc: { price: 1 },
      price_desc: { price: -1 },
      newest: { createdAt: -1 },
    };
    const sort = sortMap[req.query.sort] || { createdAt: -1 };

    const [items, total] = await Promise.all([
      Product.find(filter)
        .populate("categoryId", "name slug")
        .populate("storeId", "name slug city")
        .sort(sort)
        .skip((page - 1) * limit)
        .limit(limit),
      Product.countDocuments(filter),
    ]);

    return sendSuccess(res, {
      data: items,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  })
);

router.get(
  "/products/:id",
  asyncHandler(async (req, res) => {
    const product = await Product.findById(req.params.id)
      .populate("categoryId", "name slug")
      .populate("storeId", "name slug address city deliveryFee");
    if (!product) throw new AppError("Product not found", 404, "PRODUCT_NOT_FOUND");
    return sendSuccess(res, { data: product });
  })
);

// /api/cart
router.get(
  "/cart",
  requireAuth,
  asyncHandler(async (req, res) => {
    const cart = await Cart.findOne({ userId: req.user._id })
      .populate("items.productId", "name imageUrl unit price discountPrice stock isActive")
      .populate("items.storeId", "name deliveryFee");
    return sendSuccess(res, { data: cart || { userId: req.user._id, items: [] } });
  })
);

router.post(
  "/cart/items",
  requireAuth,
  asyncHandler(async (req, res) => {
    const { productId, quantity = 1 } = req.body;
    const product = await Product.findById(productId);
    if (!product || !product.isActive) throw new AppError("Product unavailable", 404);
    if (product.stock < quantity) throw new AppError("Insufficient stock", 400);

    let cart = await Cart.findOne({ userId: req.user._id });
    if (!cart) cart = new Cart({ userId: req.user._id, items: [] });

    const existing = cart.items.find((i) => String(i.productId) === String(productId));
    if (existing) {
      existing.quantity = Math.min(product.stock, existing.quantity + Number(quantity));
    } else {
      cart.items.push({ productId: product._id, storeId: product.storeId, quantity: Number(quantity) });
    }
    await cart.save();
    return sendSuccess(res, { message: "Cart updated", data: cart });
  })
);

router.delete(
  "/cart/items/:productId",
  requireAuth,
  asyncHandler(async (req, res) => {
    const cart = await Cart.findOneAndUpdate(
      { userId: req.user._id },
      { $pull: { items: { productId: req.params.productId } } },
      { new: true }
    );
    return sendSuccess(res, { message: "Item removed", data: cart || { items: [] } });
  })
);

// /api/orders & /api/customer
router.post(
  "/orders",
  requireAuth,
  validate(createOrderSchema),
  asyncHandler(async (req, res) => {
    const order = await placeOrderFromCart(req.user, req.body);
    return sendSuccess(res, { statusCode: 201, message: "Order placed", data: order });
  })
);

router.get(
  "/orders",
  requireAuth,
  asyncHandler(async (req, res) => {
    const orders = await Order.find({ customerId: req.user._id })
      .populate("storeId", "name")
      .sort({ createdAt: -1 });
    return sendSuccess(res, { data: orders });
  })
);

router.post(
  "/orders/:id/cancel",
  requireAuth,
  asyncHandler(async (req, res) => {
    const order = await cancelOrder(req.params.id, req.user);
    return sendSuccess(res, { message: "Order cancelled", data: order });
  })
);

router.get(
  "/customer/overview",
  requireAuth,
  asyncHandler(async (req, res) => {
    const overview = await getCustomerOverview(req.user._id);
    return sendSuccess(res, { data: overview });
  })
);

// /api/payments & /api/transactions
router.post(
  "/payments/stripe/init",
  requireAuth,
  asyncHandler(async (req, res) => {
    const result = await initializeStripePayment(req.body.orderId, req.user);
    return sendSuccess(res, { message: "Stripe checkout initialized", data: result });
  })
);

router.post(
  "/payments/stripe/verify",
  requireAuth,
  asyncHandler(async (req, res) => {
    const order = await verifyStripeSession(req.body.sessionId, req.user);
    return sendSuccess(res, { message: "Payment verified", data: order });
  })
);

router.get(
  "/transactions",
  requireAuth,
  asyncHandler(async (req, res) => {
    const filter = req.user.role === "admin" ? {} : { customerId: req.user._id };
    const txns = await Transaction.find(filter).populate("orderId", "orderNumber").sort({ createdAt: -1 });
    return sendSuccess(res, { data: txns });
  })
);

// /api/manager (Strictly scoped to assigned store)
router.get(
  "/manager/overview",
  requireAuth,
  requireRole("store_manager", "admin"),
  attachManagerStore,
  asyncHandler(async (req, res) => {
    const storeId = req.managedStore?._id || req.query.storeId;
    const data = await getManagerOverview(storeId);
    return sendSuccess(res, { data });
  })
);

router.get(
  "/manager/store",
  requireAuth,
  requireRole("store_manager"),
  attachManagerStore,
  asyncHandler(async (req, res) => sendSuccess(res, { data: req.managedStore }))
);

router.post(
  "/manager/products",
  requireAuth,
  requireRole("store_manager"),
  attachManagerStore,
  validate(createProductSchema),
  asyncHandler(async (req, res) => {
    const product = await Product.create({
      ...req.body,
      storeId: req.managedStore._id,
      slug: toSlug(`${req.body.name}-${Date.now()}`),
    });
    return sendSuccess(res, { statusCode: 201, message: "Product created", data: product });
  })
);

router.patch(
  "/manager/products/:id",
  requireAuth,
  requireRole("store_manager"),
  attachManagerStore,
  validate(updateProductSchema),
  asyncHandler(async (req, res) => {
    const product = await Product.findOneAndUpdate(
      { _id: req.params.id, storeId: req.managedStore._id },
      req.body,
      { new: true }
    );
    if (!product) throw new AppError("Product not found in your store", 404);
    return sendSuccess(res, { message: "Product updated", data: product });
  })
);

router.delete(
  "/manager/products/:id",
  requireAuth,
  requireRole("store_manager"),
  attachManagerStore,
  asyncHandler(async (req, res) => {
    const product = await Product.findOneAndDelete({
      _id: req.params.id,
      storeId: req.managedStore._id,
    });
    if (!product) throw new AppError("Product not found in your store", 404);
    return sendSuccess(res, { message: "Product deleted" });
  })
);

router.get(
  "/manager/orders",
  requireAuth,
  requireRole("store_manager"),
  attachManagerStore,
  asyncHandler(async (req, res) => {
    const orders = await Order.find({ storeId: req.managedStore._id }).sort({ createdAt: -1 });
    return sendSuccess(res, { data: orders });
  })
);

router.patch(
  "/manager/orders/:id/status",
  requireAuth,
  requireRole("store_manager"),
  attachManagerStore,
  validate(updateOrderStatusSchema),
  asyncHandler(async (req, res) => {
    const order = await Order.findOneAndUpdate(
      { _id: req.params.id, storeId: req.managedStore._id },
      { orderStatus: req.body.orderStatus },
      { new: true }
    );
    if (!order) throw new AppError("Order not found in your store", 404);
    return sendSuccess(res, { message: "Order status updated", data: order });
  })
);

// /api/admin
router.get(
  "/admin/overview",
  requireAuth,
  requireRole("admin"),
  asyncHandler(async (_req, res) => {
    const data = await getAdminOverview();
    return sendSuccess(res, { data });
  })
);

router.get(
  "/admin/managers",
  requireAuth,
  requireRole("admin"),
  asyncHandler(async (_req, res) => {
    const managers = await User.find({ role: "store_manager" }).populate("assignedStoreId", "name");
    return sendSuccess(res, { data: managers });
  })
);

router.patch(
  "/admin/users/:id/role",
  requireAuth,
  requireRole("admin"),
  asyncHandler(async (req, res) => {
    const { role, assignedStoreId } = req.body;
    const user = await User.findByIdAndUpdate(
      req.params.id,
      { role, assignedStoreId: assignedStoreId || null },
      { new: true }
    );
    if (!user) throw new AppError("User not found", 404);
    return sendSuccess(res, { message: "Role updated", data: user });
  })
);

router.get(
  "/admin/transactions",
  requireAuth,
  requireRole("admin"),
  asyncHandler(async (_req, res) => {
    const txns = await Transaction.find()
      .populate("orderId", "orderNumber finalAmount")
      .populate("customerId", "name email")
      .sort({ createdAt: -1 });
    return sendSuccess(res, { data: txns });
  })
);

// /api/upload
// NOTE: Pass a function for `destination` so multer does NOT call mkdirSync
// at module import time (which crashes with EROFS on Vercel's read-only FS).
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    try {
      fs.mkdirSync(env.uploadDir, { recursive: true });
      cb(null, env.uploadDir);
    } catch (err) {
      cb(err);
    }
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, `${Date.now()}-${Math.round(Math.random() * 1e9)}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: env.maxUploadBytes },
  fileFilter: (_req, file, cb) => {
    if (["image/jpeg", "image/png", "image/webp"].includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new AppError("Only JPEG, PNG, and WebP images are allowed", 400));
    }
  },
});

router.post(
  "/upload",
  requireAuth,
  upload.single("image"),
  asyncHandler(async (req, res) => {
    if (!req.file) throw new AppError("Image file is required", 400);
    return sendSuccess(res, {
      statusCode: 201,
      message: "Image uploaded",
      data: { filename: req.file.filename, url: `/uploads/${req.file.filename}` },
    });
  })
);

// /api/ai
router.post(
  "/ai/chat",
  validate(aiChatSchema),
  asyncHandler(async (req, res) => {
    const result = await askGroceryAssistant(req.body);
    return sendSuccess(res, { data: result });
  })
);

export default router;