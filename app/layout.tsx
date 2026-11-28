import type { Metadata } from 'next';
import { RadioProvider } from '@/components/radio/radio-player';
import { liveStreams } from '@/server/services/live-streams';
import './globals.css';
import './visual-refresh.css';
import './editorial-home.css';
import { currentProgramming } from '@/server/services/programming';
import { integrationSettings } from '@/server/services/integrations';
import { GoogleAdSense,GoogleAnalytics } from '@/components/integrations/google-scripts';
export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Biosfera Rádio TV Web', description: 'Biosfera: rádio ao vivo, informação e conexão.' };
export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const [streams,programming,integrations] = await Promise.all([liveStreams(),currentProgramming(),integrationSettings()]);
  return <html lang="pt-BR"><body><RadioProvider sources={streams.filter(stream => stream.kind === 'audio' && stream.visible)} initialProgramming={programming}>{children}</RadioProvider>{integrations.GA4_ENABLED&&integrations.GA4_MEASUREMENT_ID&&<GoogleAnalytics measurementId={integrations.GA4_MEASUREMENT_ID}/>} {integrations.ADSENSE_ENABLED&&integrations.ADSENSE_CLIENT_ID&&<GoogleAdSense clientId={integrations.ADSENSE_CLIENT_ID}/>}</body></html>;
}
