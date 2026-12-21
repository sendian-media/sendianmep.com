import { createClient } from '@sanity/client';

const QUERY = `*[_type == "newsArticle" && defined(slug.current) && defined(publishedAt) && publishedAt <= $today && defined(title) && defined(summary)] | order(publishedAt desc) {"id": _id, "slug": slug.current, title, summary, publishedAt, category, author, body, "image": featuredImage{ "url": asset->url, alt }}`;

export async function getNewsArticles(env = import.meta.env, clientFactory = createClient) {
  if (env.SANITY_ENABLED !== 'true') return null;
  if (!env.SANITY_PROJECT_ID || !env.SANITY_DATASET || !env.SANITY_API_VERSION) throw new Error('Sanity is enabled but not fully configured.');
  const client = clientFactory({ projectId: env.SANITY_PROJECT_ID, dataset: env.SANITY_DATASET, apiVersion: env.SANITY_API_VERSION, perspective: 'published', useCdn: false, ...(env.SANITY_API_READ_TOKEN ? { token: env.SANITY_API_READ_TOKEN } : {}) });
  const rows = await client.fetch(QUERY, { today: new Date().toISOString().slice(0, 10) });
  if (!Array.isArray(rows)) throw new Error('Invalid Sanity news response.');
  return rows.map((row) => {
    if (!row || typeof row.slug !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(row.slug) || typeof row.title !== 'string' || !row.title.trim() || typeof row.summary !== 'string' || !row.summary.trim() || typeof row.publishedAt !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(row.publishedAt) || !Array.isArray(row.body)) throw new Error('Invalid published Sanity news article.');
    const body = row.body.filter((block) => block?._type === 'block').map((block) => ({ ...block, markDefs: Array.isArray(block.markDefs) ? block.markDefs.filter((mark) => mark?._type === 'link' && typeof mark.href === 'string' && /^(https?:\/\/|mailto:|\/(?!\/)|#)/i.test(mark.href)) : [] }));
    let image;
    if (row.image?.url && row.image?.alt) {
      const url = new URL(row.image.url);
      if (url.protocol !== 'https:' || url.hostname !== 'cdn.sanity.io') throw new Error('Invalid Sanity image URL.');
      image = { url: url.href, alt: row.image.alt };
    }
    return { slug: row.slug, title: row.title, summary: row.summary, publishedAt: row.publishedAt, category: typeof row.category === 'string' ? row.category : '', author: typeof row.author === 'string' ? row.author : '', body, image };
  });
}
