const operations = [
  "login",
  "logout",
  "catalog",
  "features",
  "export",
  "import",
  "publish",
  "jobs",
  "report",
  "admin",
  "role",
];
export default {
  output: process.env.GIS_STANDALONE === "1" ? "standalone" : undefined,
  poweredByHeader: false,
  devIndicators: false,
  outputFileTracingRoot: process.cwd(),
  outputFileTracingIncludes: {
    "/*": ["./data/*.geojson", "./src/server/schema.sql"],
  },
  async rewrites() {
    return operations.map((name) => ({
      source: "/" + name,
      destination: "/api/" + name,
    }));
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "same-origin" },
          {
            key: "Content-Security-Policy",
            value: "frame-ancestors 'none'; object-src 'none'; base-uri 'self'",
          },
        ],
      },
    ];
  },
};
