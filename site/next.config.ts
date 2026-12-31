import type { NextConfig } from "next";

const isGitHubActions = process.env.GITHUB_ACTIONS === "true";
// The merge tool is published below the editor; see scripts/build-pages.mjs.
const basePath = process.env.SITE_BASE_PATH ?? (isGitHubActions ? "/subtitle-merger/merge" : "");

const nextConfig: NextConfig = {
  output: "export",
  trailingSlash: true,
  images: {
    unoptimized: true,
  },
  basePath,
  env: {
    NEXT_PUBLIC_BASE_PATH: basePath,
  },
  ...(basePath ? { assetPrefix: `${basePath}/` } : {}),
};

export default nextConfig;
