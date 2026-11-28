'use server';

import { randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireMutation } from '@/lib/auth/editorial';
import { operationsMutation } from '@/lib/auth/operations';
import { getPool } from '@/lib/db/pool';
import { cardFormats, coreSections } from '@/lib/home-edition.mjs';
import { publicStreamUrl } from '@/lib/live-streams.mjs';
import { homeEdition, type HomeSection } from '@/server/services/home-edition';

export type SaveState = { error?: string };
const value = (form: FormData, key: string) => String(form.get(key) ?? '').trim();
const inRange = (number: number, min: number, max: number) => Number.isInteger(number) && number >= min && number <= max;

export async function saveHomeEdition(_: SaveState, form: FormData): Promise<SaveState> {
  const actor = await requireMutation();
  const { categories } = await homeEdition();
  const ids = [...coreSections.map(section => section.id), ...Array.from({ length: 5 }, (_, index) => `category-${index}`)];
  const sections: HomeSection[] = [];
  const pins = new Set<string>();
  for (const id of ids) {
    const field = (key: string) => value(form, `${id}-${key}`);
    const core = coreSections.find(section => section.id === id);
    const category = categories.find(category => category.id === field('category'));
    const enabled = field('enabled') === 'on';
    if (!core && !category) {
      if (enabled) return { error: 'Selecione uma categoria para cada bloco ativo.' };
      continue;
    }
    const count = Number(field('count'));
    const position = Number(field('position'));
    const format = field('format') as HomeSection['format'];
    if (!inRange(count, 1, id === 'headlines' ? 5 : 12) || !inRange(position, 1, 999) || !cardFormats.includes(format)) {
      return { error: 'Confira a quantidade, a ordem e o formato de cada bloco.' };
    }
    const selected = Array.from({ length: Math.min(count, 5) }, (_, index) => field(`pin-${index}`));
    for (const pin of selected.filter(Boolean)) {
      if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(pin) || (enabled && pins.has(pin))) {
        return { error: 'Escolha matérias diferentes para as posições fixadas.' };
      }
      if (enabled) pins.add(pin);
    }
    sections.push({ id, title: core?.title ?? category!.name, category: category?.slug ?? '', categoryId: category?.id,
      format, count, enabled, position, pins: selected });
  }
  if (sections.reduce((sum, section) => sum + (section.enabled ? section.count : 0), 0) > 35) {
    return { error: 'Os blocos ativos podem somar até 35 matérias.' };
  }

  const previous = value(form, 'previous') || null;
  try {
    if (pins.size) {
      const { rows } = await getPool().query<{ id: string; categories: string[] }>(`
        SELECT n.id, ARRAY(SELECT c.slug FROM news_categories nc JOIN categories c ON c.id=nc.category_id
          WHERE nc.news_id=n.id AND c.active) AS categories
        FROM public_news n WHERE n.id=ANY($1::uuid[])`, [[...pins]]);
      const byId = new Map(rows.map(article => [article.id, article.categories]));
      if (sections.some(section => section.enabled && section.pins.some(id => id
        && (!byId.has(id) || (section.category && !byId.get(id)?.includes(section.category)))))) {
        return { error: 'Cada matéria fixada precisa estar publicada e pertencer à categoria do bloco, quando houver.' };
      }
    }
    const { rowCount } = await getPool().query(`
      WITH saved AS (
        INSERT INTO settings(key,value)
        SELECT 'HOME_EDITION',$1 WHERE $3::text IS NULL
          OR EXISTS(SELECT 1 FROM settings WHERE key='HOME_EDITION' AND value=$3)
        ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=now()
          WHERE settings.value=$3
        RETURNING key
      )
      INSERT INTO audit_log(user_id,action,entity,entity_id)
      SELECT $2,'home.edition_updated','settings',key FROM saved`,
    [JSON.stringify(sections), actor.id, previous]);
    if (!rowCount) return { error: 'A edição foi alterada em outra sessão. Recarregue a página e tente novamente.' };
  } catch {
    return { error: 'Não foi possível salvar a edição.' };
  }
  revalidatePath('/');
  redirect('/admin/homepage?salvo=1');
}

export async function saveLiveStream(_: SaveState, form: FormData): Promise<SaveState> {
  const actor = await operationsMutation();
  const id = value(form, 'id') || randomUUID();
  const name = value(form, 'name');
  const protocol = value(form, 'protocol');
  const url = publicStreamUrl(value(form, 'url'));
  const position = Number(value(form, 'position'));
  if (!/^[a-z0-9-]{1,40}$/.test(id) || !name || name.length > 120 || !['audio', 'hls', 'mp4', 'embed'].includes(protocol)
    || !url || !inRange(position, 0, 999)) {
    return { error: 'Informe nome, formato, posição e uma URL pública HTTPS sem credenciais ou parâmetros.' };
  }
  try {
    await getPool().query(`
      WITH saved AS (
        INSERT INTO live_streams(id,name,kind,protocol,public_url,position,visible,enabled)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8)
        ON CONFLICT(id) DO UPDATE SET name=excluded.name,kind=excluded.kind,protocol=excluded.protocol,
          public_url=excluded.public_url,position=excluded.position,visible=excluded.visible,enabled=excluded.enabled,updated_at=now()
        RETURNING id
      )
      INSERT INTO audit_log(user_id,action,entity,entity_id)
      SELECT $9,'stream.saved','live_streams',id FROM saved`,
    [id, name, protocol === 'audio' ? 'audio' : 'video', protocol, url, position, value(form, 'visible') === 'on', value(form, 'enabled') === 'on', actor.id]);
  } catch {
    return { error: 'Não foi possível salvar a transmissão. Confira se a migração foi aplicada.' };
  }
  revalidatePath('/', 'layout');
  redirect('/admin/transmissoes?salvo=1');
}
