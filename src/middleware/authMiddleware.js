import { fromNodeHeaders } from "better-auth/node";
import { User } from "../models/User.js";
import { AppError } from "../utils/appError.js";

export async function requireAuth(req, _res, next) {
  try {
    const auth = req.app.locals.auth;
    const session = await auth.api.getSession({
      headers: fromNodeHeaders(req.headers),
    });

    if (!session?.user) {
      return next(new AppError("Authentication required", 401, "UNAUTHORIZED"));
    }

    let userDoc = await User.findOne({ authUserId: session.user.id });
    if (!userDoc) {
      // Sync OAuth / first-time Better Auth user into domain User collection.
      // Preserve a self-selected role from sign-up (client sends
      // customer/store_manager as a Better Auth additionalField) — but never
      // let public sign-up mint an admin; admins are promoted in the DB/admin UI.
      const requestedRole = session.user.role;
      userDoc = await User.create({
        authUserId: session.user.id,
        name: session.user.name || "GreenBasket User",
        email: session.user.email.toLowerCase(),
        photoUrl: session.user.photoUrl || session.user.image || "",
        role: requestedRole === "store_manager" ? "store_manager" : "customer",
      });
    }

    if (userDoc.isBlocked) {
      return next(new AppError("Account is suspended", 403, "ACCOUNT_BLOCKED"));
    }

    req.session = session.session;
    req.user = userDoc;
    return next();
  } catch {
    return next(new AppError("Invalid or expired session", 401, "INVALID_SESSION"));
  }
}