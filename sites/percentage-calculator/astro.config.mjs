import { defineConfig } from 'astro/config';

const site = process.env.SITE_URL ?? "http://127.0.0.1:4321";

export default defineConfig({
  site,
  trailingSlash: 'always',
  output: 'static',
  build: { format: 'directory' },
});
