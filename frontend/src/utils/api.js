// Central API base URL — reads from env in production, falls back to localhost in dev
const API_BASE_URL = import.meta.env.VITE_API_URL || "http://localhost:5000";

/**
 * Retrieve auth token from localStorage safely
 */
export const getAuthToken = () => {
  try {
    const saved = localStorage.getItem("jt_auth");
    if (saved) {
      const parsed = JSON.parse(saved);
      return parsed.token || "";
    }
  } catch (err) {
    console.error("Error reading auth token:", err);
  }
  return "";
};

/**
 * Returns Authorization and JSON headers for API calls
 */
export const authHeaders = (customHeaders = {}) => {
  const token = getAuthToken();
  const headers = {
    "Content-Type": "application/json",
    ...customHeaders,
  };
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }
  return headers;
};

/**
 * Enhanced fetch wrapper that automatically attaches Authorization token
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
  return fetch(url, {
    ...options,
    headers,
  });
};

export default API_BASE_URL;
