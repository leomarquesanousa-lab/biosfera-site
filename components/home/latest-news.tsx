'use client';

import { useState } from 'react';
import Link from 'next/link';

type Headline = { id: string; slug: string; title: string };

export function LatestNews({ headlines }: { headlines: Headline[] }) {
  const [index, setIndex] = useState(0);
  const active = headlines[index % headlines.length];
  if (!active) return null;

  function move(offset: number) {
    setIndex(current => (current + offset + headlines.length) % headlines.length);
  }

  return <nav className="edition-latest" aria-labelledby="latest-news-label">
    <strong id="latest-news-label">ÚLTIMAS NOTÍCIAS</strong>
    <div className="edition-latest-headline" aria-live="polite" aria-atomic="true">
      <Link key={active.id} href={`/noticias/${active.slug}`} title={active.title}>{active.title}</Link>
    </div>
    {headlines.length > 1 && <div className="edition-latest-controls">
      <button type="button" onClick={() => move(-1)} aria-label="Notícia anterior">
        <svg aria-hidden="true" viewBox="0 0 16 16"><path d="m10 3-5 5 5 5" /></svg>
      </button>
      <button type="button" onClick={() => move(1)} aria-label="Próxima notícia">
        <svg aria-hidden="true" viewBox="0 0 16 16"><path d="m6 3 5 5-5 5" /></svg>
      </button>
    </div>}
  </nav>;
}
