/** @type {import('next').NextConfig} */
const nextConfig = {
  // Expose the pre-filled API key to the browser so the key field
  // auto-populates on first load — user can always override it.
  env: {
    NEXT_PUBLIC_GEMINI_API_KEY: process.env.NEXT_PUBLIC_GEMINI_API_KEY ?? "",
    GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID ?? "",
    GOOGLE_PROJECT_ID: process.env.GOOGLE_PROJECT_ID ?? "",
  },
  // Silence the "img" element warning for the denial letter preview
  images: {
    unoptimized: true,
  },
  // Server-external packages — these are loaded by Node.js require() at runtime
  // and are NEVER bundled by webpack. This is the correct way to handle:
  //   - Native .node binaries (@napi-rs/canvas)
  //   - ESM-only packages that rely on runtime behaviour webpack rewrites (pdfjs-dist)
  // Without this, webpack bundles pdfjs into vendor-chunks and rewrites its internal
  // worker-detection code, causing disableWorker:true to stop working.
  serverExternalPackages: ["@napi-rs/canvas", "pdfjs-dist"],
  // Keep webpack externals for older Next.js compat (belt + suspenders)
  webpack: (config, { isServer }) => {
    if (isServer) {
      config.externals = config.externals || [];
      config.externals.push({
        "@napi-rs/canvas": "commonjs @napi-rs/canvas",
        "canvas":          "commonjs canvas",
      });
    }
    return config;
  },
};

module.exports = nextConfig;
