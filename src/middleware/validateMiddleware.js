import { AppError } from "../utils/appError.js";

export function validate(schema, source = "body") {
  return (req, _res, next) => {
    const parsed = schema.safeParse(req[source]);
    if (!parsed.success) {
      const details = parsed.error.issues.map((i) => ({
        field: i.path.join("."),
        message: i.message,
      }));
      const err = new AppError("Validation failed", 422, "VALIDATION_ERROR");
      err.details = details;
      return next(err);
    }
    req[source] = parsed.data;
    return next();
  };
}