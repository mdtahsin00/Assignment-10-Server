import { Order } from "../models/Order.js";
import { Product } from "../models/Product.js";
import { Store } from "../models/Store.js";
import { User } from "../models/User.js";

export async function getAdminOverview() {
  const [customers, managers, stores, products, orderStats] = await Promise.all([
    User.countDocuments({ role: "customer" }),
    User.countDocuments({ role: "store_manager" }),
    Store.countDocuments({ isActive: true }),
    Product.countDocuments({ isActive: true }),
    Order.aggregate([
      {
        $group: {
          _id: null,
          totalOrders: { $sum: 1 },
          pendingOrders: {
            $sum: { $cond: [{ $eq: ["$orderStatus", "pending"] }, 1, 0] },
          },
          deliveredOrders: {
            $sum: { $cond: [{ $eq: ["$orderStatus", "delivered"] }, 1, 0] },
          },
          totalRevenue: {
            $sum: { $cond: [{ $eq: ["$paymentStatus", "paid"] }, "$finalAmount", 0] },
          },
        },
      },
    ]),
  ]);

  const stats = orderStats[0] || {
    totalOrders: 0,
    pendingOrders: 0,
    deliveredOrders: 0,
    totalRevenue: 0,
  };

  return {
    totalCustomers: customers,
    totalStoreManagers: managers,
    totalStores: stores,
    totalProducts: products,
    ...stats,
  };
}

export async function getManagerOverview(storeId) {
  const [productsCount, lowStockCount, orderBreakdown] = await Promise.all([
    Product.countDocuments({ storeId, isActive: true }),
    Product.countDocuments({ storeId, isActive: true, stock: { $lte: 5 } }),
    Order.aggregate([
      { $match: { storeId } },
      {
        $group: {
          _id: "$orderStatus",
          count: { $sum: 1 },
          revenue: {
            $sum: { $cond: [{ $eq: ["$paymentStatus", "paid"] }, "$finalAmount", 0] },
          },
        },
      },
    ]),
  ]);

  return { productsCount, lowStockCount, orderBreakdown };
}

export async function getCustomerOverview(customerId) {
  const [counts, recentOrders] = await Promise.all([
    Order.aggregate([
      { $match: { customerId } },
      {
        $group: {
          _id: null,
          totalOrders: { $sum: 1 },
          pendingOrders: {
            $sum: {
              $cond: [
                { $in: ["$orderStatus", ["pending", "confirmed", "packed", "out_for_delivery"]] },
                1,
                0,
              ],
            },
          },
          completedOrders: {
            $sum: { $cond: [{ $eq: ["$orderStatus", "delivered"] }, 1, 0] },
          },
          cancelledOrders: {
            $sum: { $cond: [{ $eq: ["$orderStatus", "cancelled"] }, 1, 0] },
          },
        },
      },
    ]),
    Order.find({ customerId }).populate("storeId", "name").sort({ createdAt: -1 }).limit(5),
  ]);

  const summary = counts[0] || {
    totalOrders: 0,
    pendingOrders: 0,
    completedOrders: 0,
    cancelledOrders: 0,
  };

  return { ...summary, recentOrders };
}