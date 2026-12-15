const gateway = process.env.KONG_URL || "http://localhost:8200";

export default {
  output: "standalone",
  poweredByHeader: false,
  async rewrites() {
    return [{source: "/api/:path*", destination: gateway + "/api/:path*"}];
  }
};
