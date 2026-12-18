import { defineConfig } from 'astro/config';

const vercelHost = process.env.VERCEL_PROJECT_PRODUCTION_URL ?? process.env.VERCEL_URL;
const site = process.env.SITE_URL ?? (vercelHost ? `https://${vercelHost}` : "http://127.0.0.1:4321");

export default defineConfig({
  site,
  trailingSlash: 'never',
  output: 'static',
  build: { format: 'directory' },
});
