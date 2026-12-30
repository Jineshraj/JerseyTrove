export const isAdminEmail = (email) =>
  Boolean(email) && (process.env.ADMIN_EMAILS || "")
    .split(",")
    .some((entry) => entry.trim().toLowerCase() === email.toLowerCase());

// Never grant privileges from a legacy flag or an unverified registration.
export const hasAdminAccess = (user) =>
  Boolean(user.adminVerifiedAt && isAdminEmail(user.email));
