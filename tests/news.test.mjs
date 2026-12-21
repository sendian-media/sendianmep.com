import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getNewsArticles } from '../src/lib/news.mjs';

const env = { SANITY_ENABLED: 'true', SANITY_PROJECT_ID: 'testproject', SANITY_DATASET: 'production', SANITY_API_VERSION: '2025-02-19' };
const row = { slug: 'mep-news', title: 'News title', summary: 'Summary', publishedAt: '2025-01-01', body: [{ _type: 'block', children: [{ _type: 'span', text: 'Hello' }], markDefs: [{ _type: 'link', href: 'javascript:alert(1)' }, { _type: 'link', href: 'https://example.com' }] }] };

test('Sanity is explicitly disabled until MEP configuration is supplied', async () => {
  assert.equal(await getNewsArticles({}), null);
  await assert.rejects(() => getNewsArticles({ SANITY_ENABLED: 'true' }), /not fully configured/);
});

test('published-only isolated client, parameterized date, and safe rich text', async () => {
  let config, query, params;
  const articles = await getNewsArticles(env, (c) => { config = c; return { fetch: async (q, p) => { query = q; params = p; return [row]; } }; });
  assert.equal(config.perspective, 'published'); assert.equal(config.useCdn, false);
  assert.match(query, /publishedAt <= \$today/); assert.match(params.today, /^\d{4}-\d{2}-\d{2}$/);
  assert.deepEqual(articles[0].body[0].markDefs.map((x) => x.href), ['https://example.com']);
  assert.equal(articles[0].slug, 'mep-news');
});

test('rejects invalid slugs and non-Sanity image hosts', async () => {
  const mock = (article) => () => ({ fetch: async () => [article] });
  await assert.rejects(() => getNewsArticles(env, mock({ ...row, slug: '../other' })), /Invalid published/);
  await assert.rejects(() => getNewsArticles(env, mock({ ...row, image: { url: 'https://evil.invalid/a.png', alt: 'image' } })), /Invalid Sanity image/);
});
