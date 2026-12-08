import { LiveVideo } from '@/components/home/live-video';
import { pageMetadata } from '@/lib/editorial/seo';
import { voxTvPlayer } from '@/lib/vox-streams';
import { liveStreams, type LiveStream } from '@/server/services/live-streams';
import styles from './tv.module.css';

export const metadata = pageMetadata({
  title: 'TV Biosfera ao vivo | Biosfera Rádio TV Web',
  description: 'Acompanhe a programação em vídeo ao vivo da TV Biosfera.',
  path: '/tv-ao-vivo',
});

const officialSource: LiveStream = {
  id: 'vox-tv-player',
  name: 'Player da TV Biosfera',
  kind: 'video',
  protocol: 'embed',
  public_url: voxTvPlayer,
  position: 0,
  visible: true,
  enabled: true,
};

export default async function TvPage() {
  const alternatives = (await liveStreams()).filter(
    source => source.kind === 'video' && source.visible && source.public_url !== voxTvPlayer,
  );
  return <section className={styles.page} aria-labelledby="tv-title">
    <h1 id="tv-title">TV Biosfera</h1>
    <p className="public-page-intro">Acompanhe nossa programação em vídeo ao vivo.</p>
    <div className={styles.players}>
      <LiveVideo sources={[officialSource]} sectionId="tv-voxhd" />
      {alternatives.length > 0 && <LiveVideo sources={alternatives} />}
    </div>
  </section>;
}
