import type { Metadata } from 'next';
import Link from 'next/link';
import { Fragment, Suspense } from 'react';
import { AdBanner } from '@/components/ads/banner';
import { BannerRotation } from '@/components/home/banner-rotation';
import { LatestNews } from '@/components/home/latest-news';
import { MarketTicker } from '@/components/home/market-indicators';
import { Broadcast } from '@/components/programming/broadcast';
import { currentProgramming } from '@/server/services/programming';
import { LiveVideo } from '@/components/home/live-video';
import { ChatPreview } from '@/components/home/chat-preview';
import { SongRequest } from '@/components/home/song-request';
import { HomeNewsCard } from '@/components/editorial/news-card';
import { adPositions } from '@/lib/admin/policy.mjs';
import { pageMetadata } from '@/lib/editorial/seo';
import { getSettings } from '@/server/services/settings';
import { liveStreams } from '@/server/services/live-streams';
import { publishedVideos } from '@/server/services/videos';
import { getMarketIndicators } from '@/server/services/market-indicators';
import { homeNews } from '@/server/repositories/editorial';

export const metadata: Metadata = pageMetadata({
  title: 'Biosfera Rádio TV Web | Notícias, Rádio e TV ao Vivo',
  description: 'Acompanhe notícias, rádio ao vivo, programação, entrevistas e conteúdos da Biosfera Rádio TV Web.',
  path: '/',
});

async function MarketIndicators() {
  return <MarketTicker data={await getMarketIndicators()} />;
}

export default async function Home() {
  const [settings, news, programming, streams, videos] = await Promise.all([
    getSettings(), homeNews(), currentProgramming(), liveStreams(), publishedVideos(4),
  ]);
  const videoSources = streams.filter(stream => stream.visible && stream.kind === 'video');
  const blocks = news.blocks.filter(block => block.items.length);
  const secondAdIndex = Math.floor(blocks.length / 2);
  return <div className="portal-home editorial-home">
    <header className="home-intro">
      <div className="home-welcome">
        <p className="eyebrow">SINTONIZE. PARTICIPE. CONECTE-SE.</p>
        <h1>Informação, música e conexão ao vivo.</h1>
      </div>
      <nav className="home-live-links" aria-label="Transmissões ao vivo">
        <Link href="#radio-ao-vivo">Rádio ao vivo</Link>
        <Link href="/tv-ao-vivo">TV ao vivo</Link>
        <Link href="/programacao">Programação</Link>
      </nav>
    </header>
    <div className="home-tickers">
      <Suspense fallback={<MarketTicker />}><MarketIndicators /></Suspense>
      <LatestNews headlines={news.latest.map(({ id, slug, title }) => ({ id, slug, title }))} />
    </div>
    <Broadcast siteName={settings.siteName} initial={programming} />
    <section className="home-radio" aria-labelledby="home-tv-title">
      <div className="panel-heading"><h2 id="home-tv-title">TV Biosfera</h2></div>
      <p>Acompanhe nossa programação em vídeo ao vivo.</p>
      <Link className="button" href="/tv-ao-vivo">ASSISTA AGORA</Link>
    </section>
    <div className="home-banner-area">
      <BannerRotation />
      <aside className="home-ad-placeholder" aria-label="Espaço reservado para publicidade">
        <span className="eyebrow">PUBLICIDADE</span>
        <div className="home-ad-outline" aria-hidden="true"><span /></div>
        <p>Espaço reservado<br />para anúncio</p>
      </aside>
    </div>
    {!blocks.length && <><p className="empty-state">Em breve, acompanhe aqui as notícias da Biosfera.</p>
      <AdBanner position={adPositions.homeBetween} /></>}
    {blocks.map((block, index) => <Fragment key={block.id}>
      <section className={`edition-block ${block.id === 'headlines' ? 'home-latest' : ''} ${block.id === 'latest' ? 'home-all-news' : ''}`} aria-labelledby={`edition-${block.id}`}>
        <div className="edition-heading">
          <h2 id={`edition-${block.id}`}>{block.title}</h2>
          {block.category && <Link href={`/noticias?category=${encodeURIComponent(block.category)}`}>Ver categoria</Link>}
        </div>
        <div className={`edition-grid edition-grid--${block.format}${block.id === 'headlines' ? ' edition-headlines' : ''}`}>
          {block.items.map((item, itemIndex) => <HomeNewsCard key={item.id} news={item} featured={block.id === 'headlines' && itemIndex === 0} />)}
        </div>
      </section>
      {index === 0 && <AdBanner position={adPositions.homeBetween} />}
      {index > 0 && index === secondAdIndex && <AdBanner position={adPositions.homeBottom} />}
    </Fragment>)}
    <div className="home-all-news-action"><Link className="button" href="/noticias">Ver todas as notícias</Link></div>
    <div className="portal-row community-row"><LiveVideo sources={videoSources} home /><ChatPreview /></div>
    {blocks.length < 2 && <AdBanner position={adPositions.homeBottom} />}
    {videos.length > 0 && <section className="edition-block" aria-labelledby="edition-videos">
      <div className="edition-heading"><h2 id="edition-videos">Vídeos e entrevistas</h2><Link href="/videos">Ver vídeos</Link></div>
      <div className="edition-grid edition-grid--compact">
        {videos.map(video => <article key={video.id} className="edition-video">
          <Link href={`/videos#video-${video.slug}`}>
            {/* eslint-disable-next-line @next/next/no-img-element -- Miniaturas podem vir de provedores externos. */}
            {video.thumbnail_url && <img src={video.thumbnail_url} alt="" loading="lazy" />}
            <h3>{video.title}</h3>
          </Link>
        </article>)}
      </div>
    </section>}
    <SongRequest startedAt={news.renderedAt} />
  </div>;
}
