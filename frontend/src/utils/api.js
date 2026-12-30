// Central API base URL — reads from env in production, falls back to localhost in dev
const API_BASE_URL = (import.meta.env.VITE_API_URL || "http://localhost:5000").trim().replace(/\/+$/, "");

const isTokenExpired = (token) => {
  try {
    const payload = token.split(".")[1];
    if (!payload) return true;
    const decoded = JSON.parse(
      atob(payload.replace(/-/g, "+").replace(/_/g, "/")),
    );
    return typeof decoded.exp !== "number" || decoded.exp * 1000 <= Date.now();
  } catch {
    return true;
  }
};

/**
 * Read stored auth, discarding expired or malformed sessions
 */
export const getStoredAuth = () => {
  try {
    const saved = localStorage.getItem("jt_auth");
    if (!saved) return null;
    const parsed = JSON.parse(saved);
    if (!parsed?.token || isTokenExpired(parsed.token)) {
      localStorage.removeItem("jt_auth");
      return null;
    }
    return parsed;
  } catch (err) {
    console.error("Error reading auth token:", err);
    localStorage.removeItem("jt_auth");
    return null;
  }
};

/**
 * Retrieve auth token from localStorage safely
 */
export const getAuthToken = () => getStoredAuth()?.token || "";

/**
 * True when a fetch failed because it exceeded our 10s timeout
 */
export const isTimeoutError = (error) => error?.name === "TimeoutError";

/**
 * Enhanced fetch wrapper that automatically attaches Authorization token
 * and aborts hung requests after 10 seconds.
 */
export const apiFetch = async (endpoint, options = {}) => {
  const token = getAuthToken();
  const headers = {
    ...(options.headers || {}),
  };

  if (token && !headers["Authorization"] && !headers["authorization"]) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  // Set application/json default for non-FormData bodies
  if (options.body && !(options.body instanceof FormData) && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }

  const url = endpoint.startsWith("http") ? endpoint : `${API_BASE_URL}${endpoint}`;
  const response = await fetch(url, {
    ...options,
    headers,
    signal: options.signal || AbortSignal.timeout(10000),
  });

  if (response.status === 401) {
    localStorage.removeItem("jt_auth");
    if (window.location.pathname !== "/login") {
      window.location.assign("/login");
    }
  }

  return response;
};

export default API_BASE_URL;
