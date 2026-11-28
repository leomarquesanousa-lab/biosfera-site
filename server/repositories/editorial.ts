import 'server-only';
import { cache } from 'react';
import { getPool } from '@/lib/db/pool';
import { requireEditorial } from '@/lib/auth/editorial';
import type { HomeArticle, News, Taxonomy, TaxonomyKind } from '@/lib/editorial/types';
import { statuses, uuid } from '@/lib/editorial/validation';
import { distributeEdition } from '@/lib/home-edition.mjs';
import { homeEdition, type HomeSection } from '@/server/services/home-edition';

const categoriesProjection = `COALESCE((SELECT json_agg(json_build_object('id',c.id,'name',c.name,'slug',c.slug,'active',c.active) ORDER BY c.name)
    FROM news_categories nc JOIN categories c ON c.id=nc.category_id WHERE nc.news_id=n.id), '[]') AS categories`;
const projection = `n.*, a.name AS author_name, a.bio AS author_bio, a.photo_url AS author_photo, ${categoriesProjection}`;
export type NewsFilters = { q?: string; status?: string; category?: string; author?: string; page?: string; featured?: boolean; exclude?: string; limit?: number };
export function queryValue(value: string | string[] | undefined) { return typeof value === 'string' ? value : ''; }
export async function taxonomyList(kind: TaxonomyKind, publicOnly = false): Promise<Taxonomy[]> {
  if (!publicOnly) await requireEditorial();
  const table = kind === 'categories' ? 'categories' : 'authors';
  return (await getPool().query<Taxonomy>(`SELECT * FROM ${table} ${publicOnly ? 'WHERE active' : ''} ORDER BY name,id`)).rows;
}
export async function taxonomyById(kind: TaxonomyKind, id: string) {
  await requireEditorial();
  uuid(id);
  const table = kind === 'categories' ? 'categories' : 'authors';
  return (await getPool().query<Taxonomy>(`SELECT * FROM ${table} WHERE id=$1`, [id])).rows[0] ?? null;
}
export async function listNews(filters: NewsFilters = {}, admin = false) {
  if (admin) await requireEditorial();
  const params: unknown[] = [];
  const clauses: string[] = [];
  const bind = (value: unknown) => { params.push(value); return `$${params.length}`; };
  const q = filters.q?.trim().slice(0, 200);
  if (q) {
    const ref = bind(q);
    clauses.push(`(to_tsvector('portuguese',n.title || ' ' || n.subtitle || ' ' || n.excerpt) @@ websearch_to_tsquery('portuguese',${ref})
      OR strpos(lower(n.title || ' ' || n.subtitle || ' ' || n.excerpt), lower(${ref})) > 0)`);
  }
  if (admin && filters.status && statuses.includes(filters.status as typeof statuses[number])) clauses.push(`n.status=${bind(filters.status)}`);
  if (filters.category) clauses.push(`EXISTS (SELECT 1 FROM news_categories nc JOIN categories c ON c.id=nc.category_id WHERE nc.news_id=n.id AND c.slug=${bind(filters.category)} ${admin ? '' : 'AND c.active'})`);
  if (filters.author) clauses.push(`a.slug=${bind(filters.author)}`);
  if (filters.featured) clauses.push('n.featured');
  if (filters.exclude) clauses.push(`n.id<>${bind(filters.exclude)}::uuid`);
  const table = admin ? 'news' : 'public_news';
  const from = `FROM ${table} n JOIN authors a ON a.id=n.author_id ${clauses.length ? `WHERE ${clauses.join(' AND ')}` : ''}`;
  const count = Number((await getPool().query(`SELECT count(*) ${from}`, params)).rows[0].count);
  const limit = Math.max(1, Math.min(50, filters.limit || 12));
  const pages = Math.max(1, Math.ceil(count / limit));
  const page = Math.min(pages, Math.max(1, Math.min(100000, Number.parseInt(filters.page || '1', 10) || 1)));
  const offset = (page - 1) * limit;
  const order = admin ? 'n.updated_at DESC,n.id' : 'n.visible_at DESC,n.id';
  const result = await getPool().query<News>(`SELECT ${projection} ${from} ORDER BY ${order} LIMIT ${bind(limit)} OFFSET ${bind(offset)}`, params);
  return { items: result.rows, count, pages, page };
}
export async function newsById(id: string) {
  await requireEditorial();
  uuid(id);
  return (await getPool().query<News>(`SELECT ${projection} FROM news n JOIN authors a ON a.id=n.author_id WHERE n.id=$1`, [id])).rows[0] ?? null;
}
export const publicNewsBySlug = cache(async (slug: string) => {
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) || slug.length > 180) return null;
  return (await getPool().query<News>(`SELECT ${projection} FROM public_news n JOIN authors a ON a.id=n.author_id WHERE n.slug=$1`, [slug])).rows[0] ?? null;
});
export async function sitemapNews() {
  return (await getPool().query<{ slug: string; updated_at: Date }>('SELECT slug,updated_at FROM public_news ORDER BY visible_at DESC,id LIMIT 49000')).rows;
}
export async function homeNews() {
  const { sections, saved } = await homeEdition();
  const active = sections.filter(section => section.enabled);
  const result = await getPool().query<HomeArticle>(`
    WITH candidates AS (
      (SELECT id FROM public_news ORDER BY visible_at DESC,id LIMIT 36)
      UNION
      SELECT n.id FROM unnest($1::text[]) AS section(slug)
      JOIN categories c ON c.slug=section.slug AND c.active
      CROSS JOIN LATERAL (
        SELECT pn.id FROM news_categories nc JOIN public_news pn ON pn.id=nc.news_id
        WHERE nc.category_id=c.id ORDER BY pn.visible_at DESC,pn.id LIMIT 36
      ) n
      UNION
      SELECT id FROM public_news WHERE id=ANY($2::uuid[])
    )
    SELECT n.id,n.title,n.slug,n.cover_image,n.visible_at,${categoriesProjection}
    FROM candidates JOIN public_news n USING(id) ORDER BY n.visible_at DESC,n.id`,
  [active.filter(section => section.category).map(section => section.category), active.flatMap(section => section.pins.filter(Boolean))]);
  const compose = (layout: HomeSection[]) => distributeEdition(layout, result.rows) as (HomeSection & { items: HomeArticle[] })[];
  let blocks = compose(active);
  if (!saved) {
    const remaining = 30 - blocks.reduce((count, block) => count + block.items.length, 0);
    if (remaining > 0) blocks = compose([...active, {
      id: 'more', title: 'Do arquivo recente', category: '', position: 999, format: 'horizontal',
      enabled: true, count: remaining, pins: [],
    }]);
  }
  return { blocks, latest: result.rows.slice(0, 4), renderedAt: Date.now() };
}
