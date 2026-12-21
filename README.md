# sendianmep.com
Count 1

Sendian MEP website built with Astro for Vercel. Pages are prerendered; `/api/contact` runs as a Vercel Function.

```sh
npm ci
npm run dev
npm test
npm run build
```

See `docs/integrations.md` for the MEP environment variables. For local development, put them in `.env` and never commit that file.

In Vercel, use the **Astro** framework preset and `npm run build`. Leave the Output Directory at its default: the adapter generates `.vercel/output`, including the contact function. Set the MEP environment variables in Vercel Project Settings before deploying.
