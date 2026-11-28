import { requireEditorial } from '@/lib/auth/editorial';
import { homeArticleOptions, homeEdition, type HomeSection } from '@/server/services/home-edition';
import { HomeSettingsForm } from '@/components/admin/home-settings-form';
import { saveHomeEdition } from '../../home-actions';

const formats = { large: 'Grande', square: 'Quadrado', horizontal: 'Horizontal', compact: 'Compacto' };

export default async function HomepageAdmin({ searchParams }: { searchParams: Promise<{ busca?: string; salvo?: string }> }) {
  await requireEditorial();
  const { busca, salvo } = await searchParams;
  const search = typeof busca === 'string' ? busca.trim().slice(0, 240) : '';
  const { sections, categories, saved } = await homeEdition();
  const articles = await homeArticleOptions(sections.flatMap(section => section.pins.filter(Boolean)), search);
  const blocks = [...sections];
  for (let index = 0; index < 5; index++) {
    const id = `category-${index}`;
    if (!blocks.some(section => section.id === id)) {
      blocks.push({ id, title: '', category: '', format: 'horizontal', count: 4, enabled: false, position: 30 + 10 * index, pins: [] });
    }
  }

  function block(section: HomeSection) {
    const { id } = section;
    return <details key={id} open={id === 'headlines'}>
      <summary>{section.title || 'Bloco de categoria'}{section.enabled ? '' : ' · inativo'}</summary>
      <div className="admin-home-fields">
        <label><input name={`${id}-enabled`} type="checkbox" defaultChecked={section.enabled} /> Exibir bloco</label>
        <label>Ordem<input name={`${id}-position`} type="number" min="1" max="999" defaultValue={section.position} required /></label>
        <label>Quantidade<input name={`${id}-count`} type="number" min="1" max={id === 'headlines' ? 5 : 12} defaultValue={section.count} required /></label>
        <label>Formato<select name={`${id}-format`} defaultValue={section.format}>
          {Object.entries(formats).map(([key, label]) => <option value={key} key={key}>{label}</option>)}
        </select></label>
        {id.startsWith('category-') && <label>Categoria<select name={`${id}-category`} defaultValue={section.categoryId ?? ''}>
          <option value="">Selecione</option>
          {categories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}
        </select></label>}
      </div>
      <div className="admin-home-fields">
        {Array.from({ length: 5 }, (_, index) => <label key={index}>
          {id === 'headlines' ? (index === 0 ? 'Manchete principal' : `Manchete secundária ${index}`) : `Fixar na posição ${index + 1}`}
          <select name={`${id}-pin-${index}`} defaultValue={section.pins[index] || ''}>
            <option value="">Automático</option>
            {articles.map(article => <option key={article.id} value={article.id}>{article.title}</option>)}
          </select>
        </label>)}
      </div>
    </details>;
  }

  return <section>
    <h1>Edição da homepage</h1>
    {salvo === '1' && <p role="status">Edição salva.</p>}
    <form className="admin-home-form" method="get">
      <label>Buscar matéria para fixar<input name="busca" defaultValue={search} maxLength={240} /></label>
      <button className="button secondary">Buscar</button>
    </form>
    <p>As posições automáticas recebem matérias recentes. Use a busca para localizar uma matéria antiga antes de editar os blocos.</p>
    <HomeSettingsForm action={saveHomeEdition} label="Salvar edição">
      <input type="hidden" name="previous" value={saved ?? ''} />
      {blocks.sort((a, b) => a.position - b.position).map(block)}
    </HomeSettingsForm>
  </section>;
}
