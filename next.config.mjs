/** @type {import('next').NextConfig} */
const isCapacitorBuild = process.env.CAPACITOR_BUILD === '1'

const nextConfig = {
  output: isCapacitorBuild ? 'export' : 'standalone',
  trailingSlash: true,
  devIndicators: false,
  images: { unoptimized: true },
  allowedDevOrigins: [
    '**.run.app',
    '**.europe-west2.run.app',
    'ais-dev-s6obwfkuvflbee7ofics42-503880579866.europe-west2.run.app',
    'ais-pre-s6obwfkuvflbee7ofics42-503880579866.europe-west2.run.app',
    'aistudio.google.com',
    '**.google.com',
    '**.googleusercontent.com',
    '**.googlers.com',
    'localhost',
    '127.0.0.1',
  ],
  experimental: {
    agentUpgrade: 'security',
  },
}

export default nextConfig
