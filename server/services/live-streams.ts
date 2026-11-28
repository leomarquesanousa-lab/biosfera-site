import 'server-only';
import { cache } from 'react';
import { getPool } from '@/lib/db/pool';
import { publicStreamUrl } from '@/lib/live-streams.mjs';
import { getSettings, TV_REFERENCES } from './settings';

export type LiveStream = {
  id: string;
  name: string;
  kind: 'audio' | 'video';
  protocol: 'audio' | 'hls' | 'mp4' | 'embed';
  public_url: string;
  position: number;
  visible: boolean;
  enabled: boolean;
};

const defaults = { visible: true, enabled: true };

export const liveStreams = cache(async (): Promise<LiveStream[]> => {
  const [settings, stored] = await Promise.all([
    getSettings(),
    process.env.DATABASE_URL
      ? getPool().query<LiveStream>('SELECT id,name,kind,protocol,public_url,position,visible,enabled FROM live_streams')
        .catch(() => null)
      : null,
  ]);
  const sources = new Map<string, LiveStream>([
    ['legacy-radio', { ...defaults, id: 'legacy-radio', name: 'Biosfera Rádio', kind: 'audio', protocol: 'audio', public_url: settings.radioStreamUrl, position: 10 }],
    ['legacy-camera', { ...defaults, id: 'legacy-camera', name: 'Câmera ao vivo', kind: 'video', protocol: 'embed', public_url: settings.liveCameraEmbedUrl, position: 20 }],
  ]);
  if (settings.liveCameraEmbedUrl === TV_REFERENCES.embed) {
    sources.set('legacy-hls', { ...defaults, id: 'legacy-hls', name: 'Biosfera TV', kind: 'video', protocol: 'hls', public_url: TV_REFERENCES.hls, position: 25 });
  }
  const voxAudio = publicStreamUrl(process.env.VOX_AUDIO_PUBLIC_URL);
  const voxVideo = publicStreamUrl(process.env.VOX_VIDEO_PUBLIC_URL);
  if (voxAudio) sources.set('vox-radio', { ...defaults, id: 'vox-radio', name: 'Biosfera Rádio · VoxHD', kind: 'audio', protocol: 'audio', public_url: voxAudio, position: 30 });
  if (voxVideo) sources.set('vox-tv', { ...defaults, id: 'vox-tv', name: 'Biosfera TV · Vox TV HD', kind: 'video', protocol: 'hls', public_url: voxVideo, position: 40 });
  for (const source of stored?.rows ?? []) {
    const url = publicStreamUrl(source.public_url);
    if (url) sources.set(source.id, { ...source, public_url: url });
  }
  return [...sources.values()].sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));
});
