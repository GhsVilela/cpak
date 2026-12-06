/** @type {import('next').NextConfig} */
const isDesktopStatic = process.env.CPAK_DESKTOP_STATIC === "1";

const nextConfig = {
  // Docker keeps the standalone server; desktop builds use a static export.
  output: isDesktopStatic ? "export" : "standalone",
  images: {
    unoptimized: true,
  },
  trailingSlash: true,
};

export default nextConfig;
