import { Store } from "../models/Store.js";
import { AppError } from "../utils/appError.js";

export async function attachManagerStore(req, _res, next) {
  if (req.user.role === "admin") {
    return next();
  }

  const store = await Store.findOne({ managerId: req.user._id, isActive: true });
  if (!store) {
    return next(new AppError("No store assigned to this manager", 403, "STORE_NOT_ASSIGNED"));
  }

  req.managedStore = store;
  return next();
}