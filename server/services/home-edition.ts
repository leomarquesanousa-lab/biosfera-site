import 'server-only';
import { cache } from 'react';
import { getPool } from '@/lib/db/pool';
import { coreSections } from '@/lib/home-edition.mjs';
import type { Taxonomy } from '@/lib/editorial/types';

export type HomeSection = {
  id: string;
  title: string;
  category: string;
  categoryId?: string;
  format: 'large' | 'square' | 'horizontal' | 'compact';
  count: number;
  enabled: boolean;
  position: number;
  pins: string[];
};

export const homeEdition = cache(async () => {
  const [config, taxonomy] = await Promise.all([
    getPool().query<{ value: string }>("SELECT value FROM settings WHERE key='HOME_EDITION'"),
    getPool().query<Taxonomy>(`SELECT c.* FROM categories c WHERE c.active ORDER BY EXISTS (
      SELECT 1 FROM news_categories nc JOIN public_news n ON n.id=nc.news_id WHERE nc.category_id=c.id
    ) DESC, c.name, c.id`),
  ]);
  const saved = config.rows[0]?.value;
  const categories = taxonomy.rows;
  const defaults: HomeSection[] = [
    ...(coreSections as HomeSection[]),
    ...categories.slice(0, 5).map((category, index): HomeSection => ({
      id: `category-${index}`, title: category.name, category: category.slug, categoryId: category.id,
      format: index % 2 ? 'compact' : 'horizontal', count: 4, enabled: true,
      position: 30 + index * 10, pins: [],
    })),
  ];
  const configured = saved ? JSON.parse(saved) as HomeSection[] : defaults;
  const sections = configured.map(section => {
    if (!section.categoryId) return section;
    const category = categories.find(item => item.id === section.categoryId);
    return category
      ? { ...section, title: category.name, category: category.slug }
      : { ...section, enabled: false };
  });
  return { sections, categories, saved };
});

export async function homeArticleOptions(pins: string[], search: string) {
  return (await getPool().query<{ id: string; title: string; slug: string }>(
    `SELECT id,title,slug FROM public_news WHERE id=ANY($1::uuid[])
     UNION
     (SELECT id,title,slug FROM public_news WHERE strpos(lower(title),lower($2))>0 OR slug=$2
      ORDER BY visible_at DESC,id LIMIT 80)
     ORDER BY title,id`, [pins, search],
  )).rows;
}
