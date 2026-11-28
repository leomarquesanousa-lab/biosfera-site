
import 'server-only';
import {
  latestMarketQuote, marketCurrencies, MARKET_REFRESH_MS,
  type MarketQuote, type MarketSnapshot,
} from '@/lib/market-indicators';

type IndexQuote = MarketQuote & {
  sessionStart: number;
  sessionEnd: number;
};

type Cache<T> = {
  value: T;
  nextCheck: number;
  pending?: Promise<T>;
};

const shared = globalThis as typeof globalThis & {
  biosferaMarket?: {
    currencies: Cache<MarketSnapshot['currencies']>;
    ibovespa: Cache<IndexQuote | null>;
  };
};

const cache = shared.biosferaMarket ??= {
  currencies: { value: {}, nextCheck: 0 },
  ibovespa: { value: null, nextCheck: 0 },
};

function quote(
  value: unknown,
  change: unknown,
  asOf: unknown
): MarketQuote | null {
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    value <= 0 ||
    typeof change !== 'number' ||
    !Number.isFinite(change) ||
    typeof asOf !== 'number' ||
    !Number.isSafeInteger(asOf) ||
    asOf <= 0
  ) return null;

  return { value, change, asOf };
}

async function getJson(url: string) {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'User-Agent': 'Mozilla/5.0',
  };

  if (
    new URL(url).hostname === 'economia.awesomeapi.com.br'
  ) {
    const apiKey = process.env.AWESOMEAPI_KEY?.trim();

    if (!apiKey) {
      throw new Error('AWESOMEAPI_KEY não configurada.');
    }

    headers['x-api-key'] = apiKey;
  }

  const response = await fetch(url, {
    cache: 'no-store',
    signal: AbortSignal.timeout(10000),
    headers,
  });

  if (!response.ok) {
    throw new Error(
      `Provedor de cotações: HTTP ${response.status}`
    );
  }

  return response.json();
}

function refresh<T>(
  entry: Cache<T>,
  load: (previous: T) => Promise<T>
): Promise<T> {
  if (entry.pending) return entry.pending;

  const now = Date.now();

  if (now < entry.nextCheck) {
    return Promise.resolve(entry.value);
  }

  entry.nextCheck = now + MARKET_REFRESH_MS;

  entry.pending = load(entry.value)
    .then(value => {
      entry.value = value;
      return value;
    }, error => {
      console.error(
        '[Market Indicators]',
        error instanceof Error ? error.message : 'Falha na consulta'
      );
      return entry.value;
    })
    .finally(() => {
      entry.pending = undefined;
    });

  return entry.pending;
}

async function loadCurrencies(
  previous: MarketSnapshot['currencies']
) {
  const data = await getJson(
    'https://economia.awesomeapi.com.br/json/last/USD-BRL,EUR-BRL,BTC-BRL'
  );

  const result = { ...previous };

  for (const symbol of marketCurrencies) {
    const item = data?.[symbol];

    const parsed =
      typeof item?.bid === 'string' &&
      typeof item?.pctChange === 'string' &&
      item.pctChange.trim()
        ? quote(
            Number(item.bid),
            Number(item.pctChange),
            Number(item.timestamp) * 1000
          )
        : null;

    const latest = latestMarketQuote(
      previous[symbol],
      parsed
    );

    if (latest) {
      result[symbol] = latest;
    }
  }

  return result;
}

async function loadIbovespa(
  previous: IndexQuote | null
) {
  const data = await getJson(
    'https://query1.finance.yahoo.com/v8/finance/chart/%5EBVSP?range=5d&interval=1d'
  );

  const meta = data?.chart?.result?.[0]?.meta;

  const result = meta?.symbol === '^BVSP'
    ? quote(
        meta.regularMarketPrice,
        meta.regularMarketChangePercent,
        meta.regularMarketTime * 1000
      )
    : null;

  if (!result) return previous;

  const regular = meta.currentTradingPeriod?.regular;

  return latestMarketQuote(previous, {
    ...result,
    sessionStart: Number.isFinite(regular?.start)
      ? regular.start * 1000
      : 0,
    sessionEnd: Number.isFinite(regular?.end)
      ? regular.end * 1000
      : 0,
  });
}

const b3Clock = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Sao_Paulo',
  weekday: 'short',
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

function checkIbovespa(
  previous: IndexQuote | null,
  now: number
) {
  if (!previous) return true;

  if (now < previous.sessionStart) return false;

  if (
    previous.sessionEnd &&
    now <= previous.sessionEnd + 30 * 60 * 1000
  ) return true;

  const parts = b3Clock.formatToParts(now);

  if (previous.sessionEnd) {
    const end = b3Clock.formatToParts(
      previous.sessionEnd
    );

    if (
      ['year', 'month', 'day'].every(type =>
        parts.find(part => part.type === type)?.value ===
        end.find(part => part.type === type)?.value
      )
    ) return false;
  }

  const weekday = parts.find(
    part => part.type === 'weekday'
  )?.value;

  const hour = Number(
    parts.find(part => part.type === 'hour')?.value
  );

  const minute = Number(
    parts.find(part => part.type === 'minute')?.value
  );

  return weekday !== 'Sat' &&
    weekday !== 'Sun' &&
    hour >= 10 &&
    hour * 60 + minute < 18 * 60 + 30;
}

export async function getMarketIndicators(): Promise<MarketSnapshot> {
  const [currencies, index] = await Promise.all([
    refresh(cache.currencies, loadCurrencies),

    checkIbovespa(cache.ibovespa.value, Date.now())
      ? refresh(cache.ibovespa, loadIbovespa)
      : Promise.resolve(cache.ibovespa.value),
  ]);

  const ibovespa = index
    ? {
        value: index.value,
        change: index.change,
        asOf: index.asOf,
      }
    : null;

  return { currencies, ibovespa };
}
