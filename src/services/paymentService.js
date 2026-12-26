import { stripeClient } from "../config/stripe.js";
import { env } from "../config/env.js";
import { Order } from "../models/Order.js";
import { Transaction } from "../models/Transaction.js";
import { AppError } from "../utils/appError.js";

export async function initializeStripePayment(orderId, user) {
  if (!stripeClient) {
    throw new AppError("Stripe is not configured on the server", 503, "STRIPE_UNCONFIGURED");
  }

  const order = await Order.findById(orderId);
  if (!order) throw new AppError("Order not found", 404, "ORDER_NOT_FOUND");
  if (String(order.customerId) !== String(user._id)) {
    throw new AppError("Forbidden", 403, "FORBIDDEN");
  }
  if (order.paymentStatus === "paid") {
    throw new AppError("Order is already paid", 409, "ALREADY_PAID");
  }

  const session = await stripeClient.checkout.sessions.create({
    mode: "payment",
    payment_method_types: ["card"],
    success_url: `${env.clientUrl}/dashboard/customer/orders?payment=success&orderId=${order._id}`,
    cancel_url: `${env.clientUrl}/dashboard/customer/orders?payment=cancelled&orderId=${order._id}`,
    metadata: {
      orderId: String(order._id),
      customerId: String(user._id),
    },
    line_items: order.items.map((item) => ({
      price_data: {
        currency: "usd",
        product_data: { name: `${item.name} (${item.unit})` },
        unit_amount: Math.round(item.unitPrice * 100),
      },
      quantity: item.quantity,
    })),
  });

  order.stripeSessionId = session.id;
  await order.save();

  await Transaction.findOneAndUpdate(
    { orderId: order._id, provider: "stripe" },
    { providerSessionId: session.id, status: "initiated" }
  );

  return { sessionId: session.id, checkoutUrl: session.url };
}

export async function verifyStripeSession(sessionId, user) {
  if (!stripeClient) {
    throw new AppError("Stripe is not configured", 503, "STRIPE_UNCONFIGURED");
  }

  const session = await stripeClient.checkout.sessions.retrieve(sessionId);
  const orderId = session.metadata?.orderId;
  const order = await Order.findById(orderId);
  if (!order) throw new AppError("Order not found", 404, "ORDER_NOT_FOUND");
  if (user && String(order.customerId) !== String(user._id) && user.role !== "admin") {
    throw new AppError("Forbidden", 403, "FORBIDDEN");
  }

  if (session.payment_status === "paid") {
    order.paymentStatus = "paid";
    if (order.orderStatus === "pending") order.orderStatus = "confirmed";
    await order.save();

    await Transaction.findOneAndUpdate(
      { orderId: order._id, provider: "stripe" },
      {
        providerPaymentId: session.payment_intent || session.id,
        status: "succeeded",
      }
    );
  }

  return order;
}

export async function handleStripeWebhookEvent(event) {
  if (event.type === "checkout.session.completed") {
    const session = event.data.object;
    const orderId = session.metadata?.orderId;
    if (!orderId) return;

    const order = await Order.findById(orderId);
    if (!order || order.paymentStatus === "paid") return;

    order.paymentStatus = "paid";
    if (order.orderStatus === "pending") order.orderStatus = "confirmed";
    await order.save();

    await Transaction.findOneAndUpdate(
      { orderId: order._id, provider: "stripe" },
      {
        providerPaymentId: session.payment_intent || session.id,
        status: "succeeded",
      }
    );
  }
}