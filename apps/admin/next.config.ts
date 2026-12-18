import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: [
    '@asf/contracts',
    '@asf/db',
    '@asf/shared',
    '@asf/workflow',
    '@asf/agents',
    '@asf/audit',
    '@asf/providers',
    '@asf/site-kits',
  ],
  serverExternalPackages: ['@electric-sql/pglite', 'pg'],
  poweredByHeader: false,
};

export default nextConfig;
