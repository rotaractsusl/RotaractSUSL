import type { NextConfig } from "next";

const remotePatterns: NonNullable<NonNullable<NextConfig["images"]>["remotePatterns"]> = [
  {
    protocol: "https",
    hostname: "res.cloudinary.com",
  },
  {
    protocol: "https",
    hostname: "media.rotaractsusl.org",
  },
  {
    protocol: "https",
    hostname: "**.r2.dev",
  },
  {
    protocol: "https",
    hostname: "**.rotaractsusl.org",
  },
];

const r2PublicUrl = process.env.R2_PUBLIC_URL || process.env.NEXT_PUBLIC_R2_PUBLIC_URL;
if (r2PublicUrl) {
  try {
    const parsed = new URL(r2PublicUrl);
    const alreadyAdded = remotePatterns.some((pattern) => pattern.hostname === parsed.hostname);
    if (!alreadyAdded) {
      remotePatterns.push({
        protocol: parsed.protocol === "http:" ? "http" : "https",
        hostname: parsed.hostname,
      });
    }
  } catch {
    // Ignore invalid URL in env
  }
}

const nextConfig: NextConfig = {
  images: {
    remotePatterns,
  },
};

export default nextConfig;
