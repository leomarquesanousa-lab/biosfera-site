
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET() {
  const start = Date.now();

  try {
    const response = await fetch(
      'https://economia.awesomeapi.com.br/json/last/USD-BRL,EUR-BRL,BTC-BRL',
      {
        cache: 'no-store',
        signal: AbortSignal.timeout(15000),
        headers: {
          Accept: 'application/json',
          'User-Agent': 'Mozilla/5.0',
        },
      }
    );

    const body = await response.text();

    return NextResponse.json({
      success: response.ok,
      status: response.status,
      duration: Date.now() - start,
      contentType: response.headers.get('content-type'),
      response: body.slice(0, 3000),
    });
  } catch (error) {
    return NextResponse.json({
      success: false,
      duration: Date.now() - start,
      error: error instanceof Error
        ? error.message
        : String(error),
      errorName: error instanceof Error
        ? error.name
        : null,
    });
  }
}
