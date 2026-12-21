import { defineConfig } from 'astro/config';
import vercel from '@astrojs/vercel';

export default defineConfig({
  site: 'https://sendianmep.com',
  output: 'static',
  adapter: vercel(),
  devToolbar: { enabled: false },
});
