import { getMarketIndicators } from '@/server/services/market-indicators';

export async function GET() {
  return Response.json(await getMarketIndicators(), {
    headers: { 'Cache-Control': 'no-store' },
  });
}
