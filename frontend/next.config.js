const backendUrl = (
  process.env.BACKEND_URL || "https://leadmail-backend.onrender.com"
).replace(/\/$/, "");

/** @type {import('next').NextConfig} */
const nextConfig = {
  async rewrites() {
    return {
      afterFiles: [
        {
          source: "/api/upload",
          destination: `${backendUrl}/api/upload`,
        },
        {
          source: "/api/generate",
          destination: `${backendUrl}/api/generate`,
        },
        {
          source: "/api/persona",
          destination: `${backendUrl}/api/persona`,
        },
      ],
    };
  },
};

module.exports = nextConfig;
