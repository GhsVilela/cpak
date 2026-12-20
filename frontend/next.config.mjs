/** @type {import('next').NextConfig} */
const basePath = process.env.NEXT_PUBLIC_BASE_PATH || "";
const isDemoExport = process.env.NEXT_PUBLIC_DEMO_MODE === "true" || process.env.DEMO_EXPORT === "true";
const isDesktopStatic = process.env.CPAK_DESKTOP_STATIC === "1";
const isStaticExport = isDesktopStatic || isDemoExport;

const nextConfig = {
  // Docker keeps the standalone server; desktop builds use a static export.
  output: isStaticExport ? "export" : "standalone",
  images: {
    unoptimized: true,
  },
  trailingSlash: true,
  basePath,
  assetPrefix: basePath,
};

export default nextConfig;
