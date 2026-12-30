export const MAX_QUERY_LENGTH = 100;
export const MAX_ITEM_QTY = 10;
export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 72;

const COMMON_PASSWORDS = new Set([
  "password",
  "password1",
  "password123",
  "12345678",
  "123456789",
  "1234567890",
  "qwerty123",
  "qwertyuiop",
  "abc12345",
  "iloveyou",
  "admin123",
  "welcome1",
  "welcome123",
  "letmein1",
  "football",
  "baseball",
  "superman",
  "princess",
  "sunshine",
  "trustno1",
  "starwars",
  "whatever",
  "jersey123",
  "jerseytrove",
]);

export const validatePassword = (value) => {
  if (typeof value !== "string" || value.length < PASSWORD_MIN_LENGTH) {
    return {
      ok: false,
      message: `Password must be at least ${PASSWORD_MIN_LENGTH} characters long`,
    };
  }

  if (value.length > PASSWORD_MAX_LENGTH) {
    return {
      ok: false,
      message: `Password must be ${PASSWORD_MAX_LENGTH} characters or fewer`,
    };
  }

  if (COMMON_PASSWORDS.has(value.toLowerCase())) {
    return {
      ok: false,
      message: "Please choose a stronger password that is not commonly used",
    };
  }

  return { ok: true };
};

export const escapeRegExp = (value = "") =>
  String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export const isValidProductPrice = (value) =>
  typeof value === "number" && Number.isFinite(value) && value >= 0;

export const isValidStockValue = (value) =>
  typeof value === "number" && Number.isInteger(value) && value >= 0;

export const validateItemQuantity = (value) => {
  const qty = typeof value === "number" || typeof value === "string" ? Number(value) : NaN;

  if (!Number.isInteger(qty) || qty < 1) {
    return { ok: false, message: "Quantity must be a positive integer" };
  }

  if (qty > MAX_ITEM_QTY) {
    return {
      ok: false,
      message: `Maximum ${MAX_ITEM_QTY} units allowed per item`,
    };
  }

  return { ok: true, qty };
};

export const checkStock = (stock, qty) => {
  if (typeof stock !== "number") {
    return { ok: true, tracked: false };
  }

  if (stock < qty) {
    return {
      ok: false,
      tracked: true,
      message: `Insufficient stock (only ${Math.max(0, stock)} left)`,
    };
  }

  return { ok: true, tracked: true };
};

export const resolveConfirmIntent = (currentUtr, incomingUtr, status) => {
  if (currentUtr) {
    return currentUtr === incomingUtr
      ? { action: "noop" }
      : { action: "conflict" };
  }

  if (!["AWAITING_PAYMENT", "PENDING_VERIFICATION"].includes(status)) {
    return { action: "invalid" };
  }

  return { action: "transition" };
};
