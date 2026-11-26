// Browser talks only to /api on the same origin; Next proxies to FastAPI. No keys ever reach the client.
const API = process.env.NIGHTWATCH_API || "http://localhost:8000";
export default { async rewrites() { return [{ source: "/api/:path*", destination: `${API}/:path*` }]; } };
