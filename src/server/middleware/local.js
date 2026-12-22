import {
  defineEventHandler,
  getRequestHeader,
  setResponseHeaders,
  createError,
} from "h3";
export default defineEventHandler((event) => {
  const host = getRequestHeader(event, "host");
  if (host && !/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host))
    throw createError({ statusCode: 403, statusMessage: "Local access only" });
  setResponseHeaders(event, {
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "same-origin",
    "Content-Security-Policy":
      "frame-ancestors 'none'; object-src 'none'; base-uri 'self'",
  });
});
