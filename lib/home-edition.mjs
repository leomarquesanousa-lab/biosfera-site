export const cardFormats = ['large', 'square', 'horizontal', 'compact'];
export const coreSections = [
  { id: 'headlines', title: 'Manchetes', category: '', format: 'large', count: 5, enabled: true, position: 10, pins: [] },
  { id: 'latest', title: 'Mais notícias', category: '', format: 'square', count: 8, enabled: true, position: 20, pins: [] },
];

export function distributeEdition(sections, candidates) {
  const used = new Set();
  const reserved = new Set();
  const blocks = sections.filter(section => section.enabled).sort((a, b) => a.position - b.position)
    .map(section => {
      const eligible = item => !section.category || item.categories.some(category => category.active && category.slug === section.category);
      const pins = section.pins.slice(0, section.count).map(id => {
        const item = candidates.find(item => item.id === id);
        if (!item || reserved.has(id) || !eligible(item)) return null;
        reserved.add(id);
        return item;
      });
      return { ...section, eligible, pins };
    });

  return blocks.map(({ eligible, pins, ...section }) => {
    const items = [];
    for (let slot = 0; slot < section.count; slot++) {
      const item = pins[slot] ?? candidates.find(item => !used.has(item.id) && !reserved.has(item.id) && eligible(item));
      if (!item) continue;
      used.add(item.id);
      items.push(item);
    }
    return { ...section, items };
  });
}
