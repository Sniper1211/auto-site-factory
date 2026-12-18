import { defineConfig } from 'astro/config';

const vercelHost = process.env.VERCEL_PROJECT_PRODUCTION_URL ?? process.env.VERCEL_URL;
const site = process.env.SITE_URL ?? (vercelHost ? `https://${vercelHost}` : "https://percentage-calculator-three-steel.vercel.app");

export default defineConfig({
  site,
  trailingSlash: 'never',
  output: 'static',
  build: { format: 'directory' },
});
