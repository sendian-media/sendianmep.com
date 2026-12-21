# sendianmep.com

Sendian MEP website built with Astro and the standalone Node adapter.

```sh
npm ci
npm run dev
npm test
npm run build
npm start
```

Configure local and hosting settings using `.env.example`. Never commit `.env`.
See `docs/integrations.md` for Sanity and contact integration setup.

Production requires a Node server; do not serve the `dist/` directory with a static file server.
