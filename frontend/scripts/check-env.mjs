import { loadEnv } from "vite";

const env = loadEnv("production", process.cwd(), "VITE_");
const apiUrl = (process.env.VITE_API_URL || env.VITE_API_URL || "").trim();

const fail = (message) => {
  console.error(`\n[build] ${message}`);
  console.error(
    "[build] Set VITE_API_URL to your deployed backend URL (for example https://api.example.com) before building.\n",
  );
  process.exit(1);
};

if (!apiUrl) {
  fail("VITE_API_URL is not set.");
}

let parsed;
try {
  parsed = new URL(apiUrl);
} catch {
  fail(`VITE_API_URL is not a valid URL: "${apiUrl}".`);
}

if (parsed.protocol !== "https:" || parsed.username || parsed.password || parsed.search || parsed.hash || parsed.pathname !== "/") {
  fail("VITE_API_URL must be an HTTPS origin without credentials, path, query or fragment.");
}

if (["localhost", "127.0.0.1", "0.0.0.0", "[::1]"].includes(parsed.hostname)) {
  fail(
    `VITE_API_URL points at localhost ("${apiUrl}"). A production build must not bake in a local API URL.`,
  );
}

console.log(`[build] VITE_API_URL check passed: ${parsed.origin}`);
