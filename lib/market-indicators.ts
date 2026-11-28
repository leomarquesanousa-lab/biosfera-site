export const MARKET_REFRESH_MS = 5 * 60 * 1000;
export const marketCurrencies = ['USDBRL', 'EURBRL', 'BTCBRL'] as const;

export type MarketCurrency = typeof marketCurrencies[number];
export type MarketQuote = { value: number; change: number; asOf: number };
export type MarketSnapshot = {
  currencies: Partial<Record<MarketCurrency, MarketQuote>>;
  ibovespa: MarketQuote | null;
};

export function latestMarketQuote<T extends MarketQuote>(previous?: T | null, incoming?: T | null) {
  if (!incoming || (previous && previous.asOf > incoming.asOf)) return previous ?? null;
  return incoming;
}
