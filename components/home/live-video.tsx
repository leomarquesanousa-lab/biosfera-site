'use client';

import { useEffect, useRef, useState } from 'react';
import type Hls from 'hls.js';
import type { LiveStream } from '@/server/services/live-streams';
import { claimPlayback, onOtherPlayback } from '@/lib/live-playback';
import { voxTvPlayer } from '@/lib/vox-streams';

export function LiveVideo({ sources, home = false, sectionId = 'camera-ao-vivo' }: {
  sources: LiveStream[];
  home?: boolean;
  sectionId?: string;
}) {
  const [id, setId] = useState((sources.find(source => source.enabled) ?? sources[0])?.id);
  const source = sources.find(item => item.id === id) ?? sources[0];
  const officialPlayer = source?.public_url === voxTvPlayer;
  const legacyCamera = source?.id === 'legacy-camera';
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState('');
  const [embedVersion, setEmbedVersion] = useState(0);
  const embedLoadTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const frame = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const owner = useRef({});
  const controller = useRef<{ stop: () => void; fail: () => void; wait: () => void; playing: () => void; pause: () => void } | null>(null);

  function close() {
    controller.current?.stop();
    setOpen(false);
    setStatus('');
  }

  async function openFullscreen() {
    try {
      await frame.current?.requestFullscreen();
    } catch {
      setStatus('Use o controle de tela cheia do player.');
    }
  }

  useEffect(() => onOtherPlayback(owner.current, () => {
    controller.current?.stop();
    setOpen(false);
    setStatus('');
  }), []);

  useEffect(() => () => controller.current?.stop(), []);

  useEffect(() => {
    if (!open || source?.protocol !== 'embed') return;
    embedLoadTimer.current = setTimeout(() => {
      setStatus('O player demorou para responder. Feche e tente novamente.');
    }, 15000);
    const offline = () => setStatus('Conexão interrompida. Aguardando a rede…');
    const online = () => {
      setStatus('Reconectando à transmissão…');
      setEmbedVersion(version => version + 1);
    };
    window.addEventListener('offline', offline);
    window.addEventListener('online', online);
    return () => {
      clearTimeout(embedLoadTimer.current);
      window.removeEventListener('offline', offline);
      window.removeEventListener('online', online);
    };
  }, [open, source, embedVersion]);

  function play() {
    if (!source?.enabled) return;
    claimPlayback(owner.current);
    setOpen(true);
    setStatus('Conectando à transmissão…');
    if (source.protocol === 'embed') return;
    const element = video.current;
    if (!element) return;
    controller.current?.stop();
    let engine: Hls | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let watchdog: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    let retries = 0;
    let generation = 0;
    let stableSince = 0;

    function reset() {
      generation++;
      clearTimeout(watchdog);
      watchdog = undefined;
      engine?.destroy();
      engine = undefined;
      element!.pause();
      element!.removeAttribute('src');
      element!.load();
    }
    function stop() {
      stopped = true;
      clearTimeout(timer);
      reset();
    }
    function fail() {
      if (stopped || timer) return;
      if (stableSince && Date.now() - stableSince >= 30000) retries = 0;
      stableSince = 0;
      reset();
      if (retries >= 3) {
        stop();
        setOpen(false);
        setStatus('Transmissão indisponível. Tente novamente.');
        return;
      }
      setStatus('Transmissão interrompida. Reconectando…');
      timer = setTimeout(() => { timer = undefined; void connect(); }, 2000 * 2 ** retries++);
    }
    function wait() {
      if (!stopped && !timer && !watchdog && !element!.paused) watchdog = setTimeout(fail, 15000);
    }
    async function connect() {
      if (stopped || !source) return;
      const request = ++generation;
      watchdog = setTimeout(fail, 15000);
      function start() {
        void element!.play().catch((error: DOMException) => {
          if (stopped || request !== generation || error.name === 'AbortError') return;
          if (error.name === 'NotAllowedError') {
            clearTimeout(watchdog);
            watchdog = undefined;
            setStatus('Use o botão de reprodução do vídeo para assistir.');
          } else fail();
        });
      }
      const nativeHls = Boolean(element!.canPlayType('application/vnd.apple.mpegurl'));
      function startNative() {
        if (!source) return;
        element!.src = source.public_url;
        start();
      }
      // Safari can begin native HLS within the visitor's click. Chromium may advertise
      // native HLS even when MSE provides more reliable playback for a given stream.
      if (source.protocol !== 'hls' || (nativeHls && (navigator.vendor === 'Apple Computer, Inc.' || typeof MediaSource === 'undefined'))) {
        startNative();
        return;
      }
      try {
        const { default: HlsPlayer } = await import('hls.js');
        if (stopped || request !== generation) return;
        if (!HlsPlayer.isSupported()) {
          if (nativeHls) {
            startNative();
            return;
          }
          stop();
          setOpen(false);
          setStatus('Este navegador não oferece suporte a HLS.');
          return;
        }
        engine = new HlsPlayer();
        engine.on(HlsPlayer.Events.ERROR, (_, error) => { if (error.fatal) fail(); });
        engine.on(HlsPlayer.Events.MANIFEST_PARSED, start);
        engine.loadSource(source.public_url);
        engine.attachMedia(element!);
      } catch {
        if (request === generation) fail();
      }
    }
    controller.current = {
      stop, fail, wait,
      pause: () => {
        if (stopped || timer || !element.currentSrc || !element.paused) return;
        clearTimeout(watchdog);
        watchdog = undefined;
        setStatus('Transmissão pausada.');
      },
      playing: () => {
        if (stopped) return;
        stableSince ||= Date.now();
        clearTimeout(watchdog);
        watchdog = undefined;
        setStatus('Você está assistindo ao vivo.');
      },
    };
    void connect();
  }

  if (!source) return null;
  const originalCamera = home && legacyCamera && source.protocol === 'embed';
  const titleId = `${sectionId}-title`;
  return <section className="camera-panel live-video" id={sectionId} aria-labelledby={titleId}>
    <div className="panel-heading"><h2 id={titleId}>{source.name}</h2>
      {originalCamera && <span className="eyebrow">DIRETO DA BIOSFERA</span>}
    </div>
    {sources.length > 1 && <label className="stream-picker">Fonte de vídeo
      <select value={source.id} onChange={event => { close(); setId(event.target.value); }}>
        {sources.map(item => <option key={item.id} value={item.id}>{item.name}{item.enabled ? '' : ' · indisponível'}</option>)}
      </select>
    </label>}
    <div className="camera-frame" ref={frame}>
      {source.protocol !== 'embed' && <video ref={video} hidden={!open} controls playsInline preload="none"
        aria-label={source.name} onPlaying={() => controller.current?.playing()} onWaiting={() => controller.current?.wait()}
        onPause={() => controller.current?.pause()} onStalled={() => controller.current?.wait()}
        onError={() => controller.current?.fail()} onEnded={() => controller.current?.fail()} />}
      {open && source.protocol === 'embed' && <iframe key={embedVersion} src={source.public_url} title={source.name}
        scrolling={officialPlayer ? 'no' : undefined}
        allow={officialPlayer || legacyCamera ? 'fullscreen; autoplay' : 'fullscreen'} allowFullScreen referrerPolicy="no-referrer"
        sandbox={officialPlayer || legacyCamera ? 'allow-scripts allow-same-origin' : 'allow-scripts'}
        onLoad={() => { clearTimeout(embedLoadTimer.current); setStatus(''); }}
        onError={() => { setOpen(false); setStatus('Player indisponível. Tente novamente.'); }} />}
      {!open && <div className="camera-poster">
        {originalCamera && <><div className="camera-lens" aria-hidden="true"><span>◎</span></div><p>Uma janela para a Biosfera.</p></>}
        <button type="button" className="button" disabled={!source.enabled} onClick={play}>
          {originalCamera && <span aria-hidden="true">▶ </span>}{officialPlayer ? 'ASSISTA AO VIVO' : 'Assistir ao vivo'}
        </button>
        {originalCamera && <small>A transmissão começa quando você escolhe assistir.</small>}
        {!source.enabled && <p>Transmissão indisponível.</p>}
      </div>}
    </div>
    {status && <p role="status">{status}</p>}
    {open && <div className="camera-help"><button type="button" className="text-button" onClick={close}>Fechar transmissão</button>
      {(officialPlayer || legacyCamera) && <button type="button" className="text-button" onClick={openFullscreen}>Tela cheia</button>}
      {source.protocol === 'embed' && <button type="button" className="text-button" onClick={() => {
        setStatus('Recarregando o player…');
        setEmbedVersion(version => version + 1);
      }}>Recarregar player</button>}
      {source.protocol === 'embed' && <a href={source.public_url} target="_blank" rel="noopener noreferrer">Abrir player em outra aba</a>}
    </div>}
  </section>;
}
