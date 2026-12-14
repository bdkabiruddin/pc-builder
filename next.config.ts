import { networkInterfaces } from "node:os";
import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV !== "production";
/**
 * Production builds assume HTTPS (HSTS + upgrade-insecure-requests). Set HTTPS_ONLY=false at build
 * time only for plain-HTTP previews, e.g. testing from other devices on a local network.
 */
const httpsOnly = !isDev && process.env.HTTPS_ONLY !== "false";

/**
 * Development only: let browsers on other devices use the dev server through this machine's own
 * LAN addresses (Next.js otherwise blocks dev resources such as HMR for non-localhost origins).
 * Extra hostnames (e.g. a tunnel) can be added with DEV_ALLOWED_ORIGINS="a.example,*.b.example".
 */
function devAllowedOrigins(): string[] {
  const ownAddresses = Object.values(networkInterfaces())
    .flat()
    .filter((address) => address !== undefined && address.family === "IPv4" && !address.internal)
    .map((address) => address!.address);
  const extra = (process.env.DEV_ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
  return [...new Set([...ownAddresses, ...extra])];
}

/**
 * Content Security Policy without nonces (keeps pages statically renderable).
 * 'unsafe-inline' for scripts is required by Next.js' inline bootstrap and the theme script;
 * moving to a nonce/hash-based policy is tracked for Phase 8 (see AUTHENTICATION_AND_SECURITY.md).
 */
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  // Product photos are shown from the manufacturers' own sites (D-023): any https image host.
  "img-src 'self' blob: data: https:",
  "font-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  ...(httpsOnly ? ["upgrade-insecure-requests"] : []),
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: contentSecurityPolicy },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  // Browsers ignore (and warn about) COOP on plain-HTTP origins such as LAN previews.
  ...(httpsOnly ? [{ key: "Cross-Origin-Opener-Policy", value: "same-origin" }] : []),
  ...(httpsOnly
    ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }]
    : []),
];

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // The idle dev badge covers the mobile tab bar; errors and DevTools still appear when needed.
  devIndicators: false,
  poweredByHeader: false,
  ...(isDev ? { allowedDevOrigins: devAllowedOrigins() } : {}),
  /** Native/WASM database drivers and the logger must not be bundled. */
  serverExternalPackages: ["@electric-sql/pglite", "pg", "pino"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
