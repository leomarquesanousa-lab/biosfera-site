import type { Metadata } from 'next';
import Link from 'next/link';
import { Fragment } from 'react';
import { AdBanner } from '@/components/ads/banner';
import { BannerRotation } from '@/components/home/banner-rotation';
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
import { homeNews } from '@/server/repositories/editorial';

export const metadata: Metadata = pageMetadata({
  title: 'Biosfera Rádio TV Web | Notícias, Rádio e TV ao Vivo',
  description: 'Acompanhe notícias, rádio ao vivo, programação, entrevistas e conteúdos da Biosfera Rádio TV Web.',
  path: '/',
});

export default async function Home() {
  const [settings, news, programming, streams, videos] = await Promise.all([
    getSettings(), homeNews(), currentProgramming(), liveStreams(), publishedVideos(4),
  ]);
  const videoSources = streams.filter(stream => stream.visible && stream.kind === 'video');
  const blocks = news.blocks.filter(block => block.items.length);
  const live = <>
    <Broadcast siteName={settings.siteName} initial={programming} />
    <div className="portal-row community-row"><LiveVideo sources={videoSources} /><ChatPreview /></div>
  </>;
  return <div className="portal-home editorial-home">
    <header className="edition-header">
      <h1>{settings.siteName}</h1>
      <nav aria-label="Transmissões ao vivo">
        <Link href="#radio-ao-vivo">Rádio ao vivo</Link>
        {videoSources.length > 0 && <Link href="#camera-ao-vivo">TV ao vivo</Link>}
        <Link href="/programacao">Programação</Link>
      </nav>
    </header>
    {news.latest.length > 0 && <nav className="edition-latest" aria-label="Últimas notícias">
      <strong>Últimas notícias</strong>
      <ul>{news.latest.map(item => <li key={item.id}><Link href={`/noticias/${item.slug}`}>{item.title}</Link></li>)}</ul>
    </nav>}
    {!blocks.length && <><p className="empty-state">Em breve, acompanhe aqui as notícias da Biosfera.</p>
      <AdBanner position={adPositions.homeBetween} />{live}</>}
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
      {index === Math.min(1, blocks.length - 1) && live}
    </Fragment>)}
    <div className="home-all-news-action"><Link className="button" href="/noticias">Ver todas as notícias</Link></div>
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
    <div className="home-banner-area">
      <BannerRotation />
      <aside className="home-ad-placeholder" aria-label="Espaço reservado para publicidade">
        <span className="eyebrow">PUBLICIDADE</span>
        <div className="home-ad-outline" aria-hidden="true"><span /></div>
        <p>Espaço reservado<br />para anúncio</p>
      </aside>
    </div>
    <SongRequest startedAt={news.renderedAt} />
    <AdBanner position={adPositions.homeBottom} />
  </div>;
}
