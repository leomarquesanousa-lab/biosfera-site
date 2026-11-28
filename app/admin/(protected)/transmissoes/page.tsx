import { requireOperations } from '@/lib/auth/operations';
import { liveStreams, type LiveStream } from '@/server/services/live-streams';
import { HomeSettingsForm } from '@/components/admin/home-settings-form';
import { saveLiveStream } from '../../home-actions';

function StreamFields({ source }: { source?: LiveStream }) {
  return <div className="admin-home-fields">
    <input type="hidden" name="id" value={source?.id ?? ''} />
    <label>Nome<input name="name" defaultValue={source?.name} maxLength={120} required /></label>
    <label>Tipo e formato<select name="protocol" defaultValue={source?.protocol ?? 'audio'}>
      <option value="audio">Áudio direto</option>
      <option value="hls">Vídeo HLS</option>
      <option value="mp4">Vídeo MP4</option>
      <option value="embed">Player incorporado</option>
    </select></label>
    <label>URL pública HTTPS<input name="url" type="url" defaultValue={source?.public_url} maxLength={2000} required /></label>
    <label>Posição<input name="position" type="number" min="0" max="999" defaultValue={source?.position ?? 50} required /></label>
    <label><input name="visible" type="checkbox" defaultChecked={source?.visible ?? true} /> Exibir no portal</label>
    <label><input name="enabled" type="checkbox" defaultChecked={source?.enabled ?? true} /> Disponível para reprodução</label>
  </div>;
}

export default async function StreamsAdmin({ searchParams }: { searchParams: Promise<{ salvo?: string }> }) {
  await requireOperations();
  const [sources, { salvo }] = await Promise.all([liveStreams(), searchParams]);
  return <section>
    <h1>Transmissões</h1>
    {salvo === '1' && <p role="status">Transmissão salva.</p>}
    <p>Use o link público de reprodução HTTPS fornecido pelo provedor. A posição define a ordem dentro de cada tipo.</p>
    <div className="admin-home-form">
      {sources.map(source => <details key={source.id}>
        <summary>{source.name}{!source.visible ? ' · oculta' : !source.enabled ? ' · indisponível' : ''}</summary>
        <HomeSettingsForm action={saveLiveStream} label="Salvar transmissão"><StreamFields source={source} /></HomeSettingsForm>
      </details>)}
      <details>
        <summary>Adicionar transmissão</summary>
        <HomeSettingsForm action={saveLiveStream} label="Adicionar transmissão"><StreamFields /></HomeSettingsForm>
      </details>
    </div>
  </section>;
}
