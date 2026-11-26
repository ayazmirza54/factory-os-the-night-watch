// The browser only talks to /api on its own origin. Where /api goes:
//   NIGHTWATCH_API set  -> that FastAPI (e.g. Cloud Run)
//   next dev            -> local FastAPI on 127.0.0.1:8000 (make api)
//   Vercel production   -> the Python function in api/index.py
// No keys ever reach the client.
const EXTERNAL = process.env.NIGHTWATCH_API;
const DEV = process.env.NODE_ENV === "development";
export default {
  async rewrites() {
    return [{
      source: "/api/:path*",
      destination: EXTERNAL ? `${EXTERNAL}/api/:path*` : DEV ? "http://127.0.0.1:8000/api/:path*" : "/api/",
    }];
  },
};
