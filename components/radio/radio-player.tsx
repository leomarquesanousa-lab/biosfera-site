'use client';
import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { RadioWave } from './radio-wave';
import { LiveBadge } from '@/components/live-badge';
import type { Slot } from '@/server/services/programming';
import type { LiveStream } from '@/server/services/live-streams';
import { claimPlayback, onOtherPlayback } from '@/lib/live-playback';
import { voxRadioPlayer } from '@/lib/vox-streams';
import styles from './vox-radio.module.css';
export type RadioProgramming={current:Slot|null;next:Slot[]};
type Status = 'paused' | 'loading' | 'playing' | 'error';
const labels = { paused: 'Pronta para ouvir', loading: 'Conectando à rádio…', playing: 'Você está ouvindo ao vivo', error: 'Não foi possível conectar. Tente novamente.' };
const RadioContext=createContext<{status:Status;volume:number;toggle:()=>void;changeVolume:(value:number)=>void;programming:RadioProgramming;sources:LiveStream[];source:LiveStream|undefined;select:(id:string)=>void}|null>(null);
const OpenVoxRadio = createContext<() => void>(() => {});

export function RadioProvider({ sources, children, initialProgramming }: { sources: LiveStream[]; children:React.ReactNode; initialProgramming:RadioProgramming }) {
  const voxOwner = useRef({});
  const [voxOpen, setVoxOpen] = useState(false);
  const [minimized, setMinimized] = useState(false);
  useEffect(() => onOtherPlayback(voxOwner.current, () => setVoxOpen(false)), []);

  function openVoxRadio() {
    claimPlayback(voxOwner.current);
    setVoxOpen(true);
    setMinimized(false);
  }

  const audio = useRef<HTMLAudioElement>(null);
  const wanted = useRef(false);
  const retries = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const watchdog = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [status, setStatus] = useState<Status>('paused');
  const [volume, setVolume] = useState(0.7);
  const [programming,setProgramming]=useState(initialProgramming);
  const [sourceId,setSourceId]=useState((sources.find(source => source.enabled) ?? sources[0])?.id);
  const source = sources.find(item => item.id === sourceId) ?? sources[0];
  const attempt = useRef(0);
  useEffect(()=>{let stopped=false;let poll:ReturnType<typeof setTimeout>;const controller=new AbortController();async function tick(){if(!document.hidden)try{const response=await fetch('/api/programacao',{signal:controller.signal});if(response.ok&&!stopped)setProgramming(await response.json());}catch{}if(!stopped)poll=setTimeout(tick,30000);}poll=setTimeout(tick,30000);return ()=>{stopped=true;controller.abort();clearTimeout(poll);};},[]);
  useEffect(() => {
    if (audio.current) audio.current.volume = 0.7;
    const unsubscribe = onOtherPlayback(audio, () => {
      if (!wanted.current) return;
      wanted.current = false;
      attempt.current++;
      clearTimers();
      audio.current?.pause();
      audio.current?.removeAttribute('src');
      audio.current?.load();
      setStatus('paused');
    });
    return () => { unsubscribe(); clearTimers(); };
  }, []);
  function clearTimers() {
    if (timer.current) clearTimeout(timer.current);
    if (watchdog.current) clearTimeout(watchdog.current);
    timer.current = null; watchdog.current = null;
  }
  function failed() {
    if (!wanted.current || timer.current) return;
    if (watchdog.current) clearTimeout(watchdog.current);
    watchdog.current = null;
    if (retries.current >= 3) {
      wanted.current = false; audio.current?.pause(); setStatus('error'); return;
    }
    setStatus('loading');
    const delay = 2000 * 2 ** retries.current++;
    timer.current = setTimeout(() => { timer.current = null; start(); }, delay);
  }
  function start() {
    if (!audio.current || !wanted.current) return;
    const request = ++attempt.current;
    setStatus('loading');
    audio.current.load();
    watchdog.current = setTimeout(failed, 15000);
    void audio.current.play().catch((error: DOMException) => {
      if (!wanted.current || request !== attempt.current || error.name === 'AbortError') return;
      if (error.name === 'NotAllowedError') { clearTimers(); wanted.current = false; setStatus('error'); }
      else failed();
    });
  }
  function toggle() {
    if (wanted.current) {
      wanted.current = false; clearTimers(); audio.current?.pause(); setStatus('paused');
    } else if (source?.enabled && audio.current) {
      claimPlayback(audio);
      audio.current.src = source.public_url;
      wanted.current = true;
      retries.current = 0;
      start();
    }
  }
  function select(id: string) {
    if (id === source?.id) return;
    wanted.current = false;
    attempt.current++;
    clearTimers();
    audio.current?.pause();
    audio.current?.removeAttribute('src');
    audio.current?.load();
    setSourceId(id);
    setStatus('paused');
  }
  function changeVolume(value:number) { setVolume(value);if(audio.current)audio.current.volume=value; }
  return <RadioContext.Provider value={{status,volume,toggle,changeVolume,programming,sources,source,select}}>
    <OpenVoxRadio.Provider value={openVoxRadio}>{children}</OpenVoxRadio.Provider>
    <audio ref={audio} preload="none" onPlaying={() => { if (!wanted.current) return; clearTimers(); setStatus('playing'); }} onError={failed} onEnded={failed} onWaiting={() => { if (wanted.current) { setStatus('loading'); if (!watchdog.current) watchdog.current = setTimeout(failed, 15000); } }} />
    {!voxOpen && sources.length > 0 && <RadioPlayer />}
    {voxOpen && <section className={styles.dock} aria-label="Player Rádio Biosfera">
      <div className={styles.toolbar}>
        <strong>Rádio Biosfera · VoxHD</strong>
        <button type="button" aria-expanded={!minimized} aria-controls="vox-radio-controls" onClick={() => setMinimized(!minimized)}>
          {minimized ? 'Expandir' : 'Minimizar'}
        </button>
        <button type="button" aria-label="Fechar player Rádio Biosfera" onClick={() => setVoxOpen(false)}>Fechar</button>
      </div>
      <div id="vox-radio-controls" hidden={minimized}>
        <iframe src={voxRadioPlayer} title="Rádio Biosfera — player VoxHD" height={112} allow="autoplay 'none'" />
      </div>
    </section>}
  </RadioContext.Provider>;
}
function useRadio() {
  const radio=useContext(RadioContext);
  if(!radio)throw new Error('Player fora do provedor.');
  return radio;
}
function RadioSourcePicker() {
  const { sources, source, select } = useRadio();
  if (sources.length < 2) return null;
  return <label className="stream-picker">Fonte de áudio
    <select value={source?.id} onChange={event => select(event.target.value)}>
      {sources.map(item => <option key={item.id} value={item.id}>{item.name}{item.enabled ? '' : ' · indisponível'}</option>)}
    </select>
  </label>;
}
export function useRadioProgramming(){return useRadio().programming;}
export function HeaderListen() {
  const open = useContext(OpenVoxRadio);
  return <button type="button" className="header-listen" onClick={open}><span aria-hidden="true">▶</span><span>Ouça ao vivo</span></button>;
}
function RadioPlayer() {
  const {status,volume,toggle,changeVolume,programming,source}=useRadio();
  const current=programming.current;
  const description=current?[current.title||current.program?.name,current.program?.presenters.map(p=>p.name).join(' · ')].filter(Boolean).join(' / '):'Sua companhia, em qualquer lugar.';
  return <section className="radio-player" aria-label="Player da rádio">
    <div className="radio-identity">{status === 'playing' && <LiveBadge/>}<div><strong>{source?.name}</strong><span title={description}>{description}</span></div></div><RadioWave playing={status==='playing'} compact/><RadioSourcePicker/>
    <button type="button" className="play-button" disabled={!source?.enabled} onClick={toggle} aria-label={status === 'playing' || status === 'loading' ? 'Pausar rádio' : 'Ouvir rádio'}>{status === 'playing' || status === 'loading' ? 'Ⅱ' : '▶'}</button>
    <span className="player-status" role="status">{source?.enabled ? labels[status] : 'Transmissão indisponível.'}</span>
    <label className="volume">Volume<input aria-label="Volume" type="range" min="0" max="1" step="0.01" value={volume} onChange={event => changeVolume(Number(event.target.value))} /></label>
  </section>;
}
export function HomeRadio({siteName,nowPlaying}:{siteName:string;nowPlaying?:{name:string;presenters:string}}) {
  const open = useContext(OpenVoxRadio);
  const {status,volume,toggle,changeVolume,source}=useRadio();
  const active=status==='playing'||status==='loading';
  return <section className="home-radio" aria-labelledby="radio-title" id="radio-ao-vivo"><div className="panel-heading"><h2 id="radio-title">Rádio Biosfera</h2>{status === 'playing' && <LiveBadge/>}</div>
    <div className={styles.station} id="radio-voxhd">
      <h3>Rádio Biosfera · VoxHD</h3>
      <p>Ouça nossa programação ao vivo, de onde estiver.</p>
      <button type="button" className="listen-button" onClick={open}>OUÇA AGORA</button>
    </div>
    <div className={styles.station} id="radio-original">
      <h3>Rádio Biosfera · Transmissão original</h3>
    <div className="radio-feature"><RadioWave playing={status==='playing'}/>
      <div><p className="radio-tagline">A sua companhia, em qualquer lugar.</p></div></div>
    {nowPlaying&&<div className="now-playing"><small>NO AR AGORA</small><strong>{nowPlaying.name}</strong><span>{nowPlaying.presenters}</span></div>}<p className="radio-station">{siteName}</p><div className="home-radio-controls"><button type="button" className="listen-button" disabled={!source?.enabled} aria-label={active?'Pausar transmissão':'Iniciar transmissão'} onClick={toggle}><span aria-hidden="true">{active?'Ⅱ':'▶'}</span>{active?'Pausar':'Ouvir agora'}</button><label>Volume<input aria-label="Volume da transmissão" type="range" min="0" max="1" step="0.01" value={volume} onChange={event=>changeVolume(Number(event.target.value))}/></label></div>
    <RadioSourcePicker/><p className="home-radio-status" aria-live="polite">{source?.enabled ? labels[status] : 'Transmissão indisponível.'}</p>
    </div>
  </section>;
}
