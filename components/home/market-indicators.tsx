'use client';

import { useEffect, useState } from 'react';
import { latestMarketQuote, marketCurrencies, MARKET_REFRESH_MS, type MarketSnapshot } from '@/lib/market-indicators';

const reais = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const points = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
const percent = new Intl.NumberFormat('pt-BR', {
  style: 'percent', signDisplay: 'exceptZero', maximumFractionDigits: 2,
});

function mergeSnapshots(previous: MarketSnapshot, incoming?: MarketSnapshot) {
  if (!incoming) return previous;
  const currencies = { ...previous.currencies };
  for (const currency of marketCurrencies) {
    const latest = latestMarketQuote(currencies[currency], incoming.currencies[currency]);
    if (latest) currencies[currency] = latest;
  }
  return { currencies, ibovespa: latestMarketQuote(previous.ibovespa, incoming.ibovespa) };
}

export function MarketTicker({ data: initial }: { data?: MarketSnapshot }) {
  const [updates, setUpdates] = useState<MarketSnapshot>();
  const data = initial && mergeSnapshots(initial, updates);
  const enabled = Boolean(initial);

  useEffect(() => {
    if (!enabled) return;
    let checkedAt = Date.now();
    let active: AbortController | undefined;
    let timer: number;
    function schedule() {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => { void update(); }, MARKET_REFRESH_MS);
    }
    async function update() {
      if (active) return;
      checkedAt = Date.now();
      schedule();
      const controller = new AbortController();
      active = controller;
      const deadline = window.setTimeout(() => controller.abort(), 10000);
      try {
        const response = await fetch('/api/market-indicators', { cache: 'no-store', signal: controller.signal });
        if (!response.ok) return;
        const incoming: MarketSnapshot = await response.json();
        if (!controller.signal.aborted) setUpdates(previous => previous ? mergeSnapshots(previous, incoming) : incoming);
      } catch {
        // Keep the displayed quotes until the next scheduled request.
      } finally {
        window.clearTimeout(deadline);
        active = undefined;
      }
    }
    schedule();
    const onVisible = () => {
      if (!document.hidden && Date.now() - checkedAt >= MARKET_REFRESH_MS) void update();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      active?.abort();
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [enabled]);

  const items = [
    { name: 'Dólar comercial', quote: data?.currencies?.USDBRL, format: reais },
    { name: 'Euro', quote: data?.currencies?.EURBRL, format: reais },
    { name: 'Ibovespa', quote: data?.ibovespa, format: points, unit: ' pts' },
    { name: 'Bitcoin', quote: data?.currencies?.BTCBRL, format: reais },
  ];
  return <section className="home-market-indicators" aria-label="Indicadores econômicos" tabIndex={0}>
    <div className="market-track">
      {[0, 1].map(copy => <ul key={copy} aria-hidden={copy === 1 ? true : undefined}>
        {items.map(({ name, quote, format, unit }) => <li key={name}>
          <strong>{name}</strong>
          {quote ? <>
            <span>{format.format(quote.value)}{unit}</span>
            <span className={quote.change > 0 ? 'market-up' : quote.change < 0 ? 'market-down' : undefined}>
              {quote.change !== 0 && <span aria-hidden="true">{quote.change > 0 ? '▴ ' : '▾ '}</span>}
              {percent.format(quote.change / 100)}
            </span>
          </> : <span className="market-unavailable">{data ? 'Indisponível' : '…'}</span>}
        </li>)}
      </ul>)}
    </div>
  </section>;
}

