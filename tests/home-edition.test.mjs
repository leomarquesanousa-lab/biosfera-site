import test from 'node:test';
import assert from 'node:assert/strict';
import { coreSections, distributeEdition } from '../lib/home-edition.mjs';
import { publicStreamUrl } from '../lib/live-streams.mjs';

const article = (id, slug = 'cultura', active = true) => ({ id, categories: [{ slug, active }] });
const ids = blocks => blocks.map(block => block.items.map(item => item.id));

test('reserva as posições fixadas dos próximos blocos e completa automaticamente em ordem recente', () => {
  const [headlines, latest] = coreSections;
  const sections = [
    { ...latest, category: 'cultura', position: 30, count: 2, pins: ['', 'novo'] },
    { ...headlines, count: 2, pins: ['antigo'] },
  ];
  assert.deepEqual(ids(distributeEdition(sections, [
    article('novo'), article('politica', 'politica'), article('cultura'), article('antigo'),
  ])), [['antigo', 'politica'], ['cultura', 'novo']]);
});

test('ignora fixações invisíveis, inválidas ou duplicadas e blocos inativos', () => {
  const [headlines, latest] = coreSections;
  const blocks = distributeEdition([
    { ...headlines, count: 1, pins: ['agendada'] },
    { ...latest, count: 3, category: 'cultura', pins: ['fora', 'inativa', 'fora'] },
    { ...latest, id: 'off', enabled: false, pins: ['livre'] },
  ], [article('livre'), article('fora', 'esporte'), article('inativa', 'cultura', false), article('segunda')]);
  assert.deepEqual(ids(blocks), [['livre'], ['segunda']]);
});

test('aceita HTTPS público e recusa URLs com credenciais, parâmetros e protocolos de ingestão', () => {
  assert.equal(publicStreamUrl('https://radio.example:6912/stream'), 'https://radio.example:6912/stream');
  for (const value of ['http://example.test/live', 'rtmp://example.test/live', 'https://user:pass@example.test/live',
    'https://example.test/live?token=private', 'https://example.test/live#key', 'https://voxhd.com.br/streaming',
    'https://voxtvhd.com.br/login', 'javascript:alert(1)', null]) {
    assert.equal(publicStreamUrl(value), null);
  }
});
