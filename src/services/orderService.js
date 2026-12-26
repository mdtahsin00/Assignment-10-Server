import crypto from "crypto";
import mongoose from "mongoose";
import { Cart } from "../models/Cart.js";
import { Order } from "../models/Order.js";
import { Product } from "../models/Product.js";
import { Store } from "../models/Store.js";
import { Transaction } from "../models/Transaction.js";
import { AppError } from "../utils/appError.js";

export async function placeOrderFromCart(user, payload) {
  const existing = await Order.findOne({ idempotencyKey: payload.idempotencyKey });
  if (existing) return existing;

  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    const cart = await Cart.findOne({ userId: user._id }).session(session);
    if (!cart || cart.items.length === 0) {
      throw new AppError("Your cart is empty", 400, "EMPTY_CART");
    }

    const storeId = cart.items[0].storeId;
    const sameStore = cart.items.every((i) => String(i.storeId) === String(storeId));
    if (!sameStore) {
      throw new AppError("Checkout supports one store per order", 400, "MULTI_STORE_CART");
    }

    const store = await Store.findById(storeId).session(session);
    if (!store || !store.isActive) {
      throw new AppError("Store is unavailable", 400, "STORE_UNAVAILABLE");
    }

    let subtotal = 0;
    let discount = 0;
    const orderItems = [];

    for (const item of cart.items) {
      const product = await Product.findOneAndUpdate(
        { _id: item.productId, storeId, isActive: true, stock: { $gte: item.quantity } },
        { $inc: { stock: -item.quantity } },
        { new: true, session }
      );

      if (!product) {
        throw new AppError("Insufficient stock or inactive product", 409, "OUT_OF_STOCK");
      }

      const effectivePrice =
        product.discountPrice !== null && product.discountPrice < product.price
          ? product.discountPrice
          : product.price;
      const itemDiscount = Math.max(0, (product.price - effectivePrice) * item.quantity);
      const lineTotal = Number((effectivePrice * item.quantity).toFixed(2));

      subtotal += product.price * item.quantity;
      discount += itemDiscount;

      orderItems.push({
        productId: product._id,
        name: product.name,
        unit: product.unit,
        imageUrl: product.imageUrl,
        unitPrice: effectivePrice,
        quantity: item.quantity,
        lineTotal,
      });
    }

    const deliveryCharge = Number(store.deliveryFee || 0);
    const finalAmount = Number(Math.max(0, subtotal - discount + deliveryCharge).toFixed(2));
    const orderNumber = `GB-${Date.now()}-${crypto.randomInt(100, 999)}`;

    const [order] = await Order.create(
      [
        {
          orderNumber,
          idempotencyKey: payload.idempotencyKey,
          customerId: user._id,
          storeId: store._id,
          items: orderItems,
          customerName: payload.customerName,
          contactNumber: payload.contactNumber,
          deliveryAddress: payload.deliveryAddress,
          subtotal: Number(subtotal.toFixed(2)),
          discount: Number(discount.toFixed(2)),
          deliveryCharge,
          finalAmount,
          paymentMethod: payload.paymentMethod,
          paymentStatus: "pending",
          orderStatus: "pending",
        },
      ],
      { session }
    );

    await Transaction.create(
      [
        {
          transactionRef: `TXN-${crypto.randomUUID()}`,
          orderId: order._id,
          customerId: user._id,
          storeId: store._id,
          provider: payload.paymentMethod,
          amount: finalAmount,
          currency: "usd",
          status: "initiated",
        },
      ],
      { session }
    );

    cart.items = [];
    await cart.save({ session });

    await session.commitTransaction();
    return order;
  } catch (err) {
    await session.abortTransaction();
    throw err;
  } finally {
    session.endSession();
  }
}

export async function cancelOrder(orderId, actor) {
  const order = await Order.findById(orderId);
  if (!order) throw new AppError("Order not found", 404, "ORDER_NOT_FOUND");

  const isOwner = String(order.customerId) === String(actor._id);
  const isAdmin = actor.role === "admin";
  if (!isOwner && !isAdmin) {
    throw new AppError("Forbidden", 403, "FORBIDDEN");
  }

  if (["delivered", "cancelled"].includes(order.orderStatus)) {
    throw new AppError("Order cannot be cancelled", 400, "INVALID_STATE");
  }

  // Restore inventory
  for (const item of order.items) {
    await Product.findByIdAndUpdate(item.productId, { $inc: { stock: item.quantity } });
  }

  order.orderStatus = "cancelled";
  if (order.paymentStatus === "pending") order.paymentStatus = "cancelled";
  await order.save();
  return order;
}