import { test,expect,type BrowserContext } from '@playwright/test';
import { Pool } from 'pg';
import { randomUUID,randomBytes,createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
if(process.env.BIOSFERA_E2E!=='1')throw new Error('Use npm run test:e2e.');
const pool=new Pool({connectionString:process.env.DATABASE_URL});
test.afterAll(()=>pool.end());
test.setTimeout(60000);
async function auth(context:BrowserContext) {
  const user=(await pool.query("SELECT id FROM users WHERE role='OWNER' LIMIT 1")).rows[0];
  const token=randomBytes(32).toString('hex');
  await pool.query("INSERT INTO sessions(id,user_id,token_hash,expires_at) VALUES($1,$2,$3,now()+interval '1 hour')",[randomUUID(),user.id,createHash('sha256').update(token).digest('hex')]);
  await context.addCookies([{name:'__Host-biosfera_session',value:token,domain:'localhost',path:'/',secure:true,httpOnly:true,sameSite:'Lax'}]);
}
test('home: zero, uma, duas e mais notícias, destaque, cronologia, sem duplicar e layout',async({page})=>{
  await pool.query("UPDATE news SET status='ARCHIVED'");
  const author=randomUUID(),category=randomUUID();
  await pool.query("INSERT INTO authors(id,name,slug) VALUES($1,'Equipe home','equipe-home')",[author]);
  await pool.query("INSERT INTO categories(id,name,slug) VALUES($1,'Cultura','cultura-home')",[category]);
  async function article(slug:string,status:string,featured=false,days=0) {
    const id=randomUUID();
    await pool.query("INSERT INTO news(id,title,slug,body,excerpt,author_id,status,published_at,scheduled_at,featured) VALUES($1,$2,$2,'Conteúdo da notícia','Resumo editorial',$3,$4,now()-$5*interval '1 day',now()+interval '1 day',$6)",[id,slug,author,status,days,featured]);
    await pool.query('INSERT INTO news_categories(news_id,category_id) VALUES($1,$2)',[id,category]);return id;
  }
  await article('rascunho-oculto','DRAFT',true);await article('arquivo-oculto','ARCHIVED',true);const scheduled=await article('agendada-futura','SCHEDULED',true);
  await page.goto('/');
  await expect(page.getByText('Em breve, acompanhe aqui as notícias da Biosfera.',{exact:true})).toBeVisible();
  await expect(page.locator('.portal-home .news-card')).toHaveCount(0);
  await expect(page.locator('.portal-home')).not.toContainText('Nenhuma notícia');
  const first=await article('noticia-unica','PUBLISHED',false,3);
  await page.reload();
  await expect(page.locator('.home-latest .news-card')).toHaveCount(1);
  await expect(page.locator('.home-latest .edition-grid')).toHaveCount(1);
  await expect(page.getByText('Em breve, acompanhe aqui as notícias da Biosfera.',{exact:true})).toHaveCount(0);
  await article('noticia-recente','PUBLISHED');
  await article('destaque-antigo','PUBLISHED',true,10);
  await page.reload();
  await expect(page.locator('.home-latest .news-card')).toHaveCount(3);
  await expect(page.locator('.home-latest .news-card h3')).toHaveText(['noticia-recente','noticia-unica','destaque-antigo']);
  await expect(page.locator('.home-latest .news-card')).toHaveCount(3);
  await pool.query('UPDATE news SET featured=true WHERE id=$1',[first]);
  await page.reload();
  await expect(page.locator('.home-latest .news-card h3')).toHaveText(['noticia-recente','noticia-unica','destaque-antigo']);
  const titles=await page.locator('.portal-home .news-card h3').allTextContents();
  expect(new Set(titles).size).toBe(titles.length);
  for(const name of ['rascunho-oculto','arquivo-oculto','agendada-futura'])expect(titles).not.toContain(name);
  await pool.query("UPDATE news SET scheduled_at=now()-interval '1 minute' WHERE id=$1",[scheduled]);
  await page.reload();await expect(page.locator('.home-latest')).toContainText('agendada-futura');
  await page.setViewportSize({width:1440,height:1000});
  for(const row of ['.broadcast-row','.community-row','.home-latest .edition-grid']) {
    const boxes=await page.locator(`${row}>*`).evaluateAll(elements=>elements.map(el=>({x:el.getBoundingClientRect().x,y:el.getBoundingClientRect().y})));
    expect(Math.abs(boxes[0].y-boxes[1].y)).toBeLessThan(2);expect(boxes[1].x).toBeGreaterThan(boxes[0].x);
  }
  await page.screenshot({path:'test-results/home21-desktop.png',fullPage:true});
  await page.setViewportSize({width:390,height:844});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  const mobile=await page.locator('.broadcast-row>*').evaluateAll(elements=>elements.map(el=>el.getBoundingClientRect().y));expect(mobile[1]).toBeGreaterThan(mobile[0]);
  await page.screenshot({path:'test-results/home21-mobile.png',fullPage:true});
  for(let i=0;i<34;i++)await article(`grade-adicional-${i}`,'PUBLISHED',false,20+i);
  await page.reload();
  await expect(page.locator('.home-latest .news-card')).toHaveCount(5);
  await expect(page.locator('.home-all-news .news-card')).toHaveCount(8);
  const links=await page.locator('.portal-home .home-news-link').evaluateAll(els=>els.map(el=>el.getAttribute('href')));
  expect(links.length).toBe(30);
  expect(new Set(links).size).toBe(links.length);
  await expect(page.locator('.home-latest a[href="/noticias"]')).toHaveCount(0);
  await expect(page.getByRole('link',{name:'Ver todas as notícias', exact:true})).toHaveAttribute('href','/noticias');
  for(const [width,columns] of [[1440,4],[768,4],[390,2],[320,2]]) {
    await page.setViewportSize({width,height:1000});
    const grid=page.locator('.home-all-news .edition-grid');
    expect(await grid.evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length)).toBe(columns);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    await page.screenshot({path:`test-results/home-news-grid-${width}.png`,fullPage:true});
  }
  await page.locator('.home-all-news .home-news-link').first().click();
  await expect(page.locator('h1')).toContainText('grade-adicional-1');
  await page.goto('/');
  await page.getByRole('link',{name:'Ver todas as notícias', exact:true}).click();
  await expect(page).toHaveURL(/\/noticias$/);
});
test('VoxHD carrega por clique, mantém a rádio entre páginas e alterna os players', async ({ page }) => {
  await page.route('https://player.voxhd.com.br/player-topo-8/6912', route =>
    route.fulfill({ contentType: 'text/html', body: '<button>Reproduzir rádio</button>' }));
  await page.route('https://playerv.voxtvhd.com.br/video/biosfera/**', route =>
    route.fulfill({ contentType: 'text/html', body: '<button>Reproduzir TV</button>' }));
  await page.route('https://playerv.tvr.ovh/**', route =>
    route.fulfill({ contentType: 'text/html', body: '<button>Reproduzir câmera original</button>' }));

  const radio = page.locator('iframe[title="Rádio Biosfera — player VoxHD"]');
  const tv = page.locator('iframe[title="Player da TV Biosfera"]');
  const camera = page.locator('#camera-ao-vivo');
  await page.goto('/');
  await page.getByRole('button', { name: 'Recusar', exact: true }).click();
  await expect(radio).toHaveCount(0);
  await page.getByRole('button', { name: 'OUÇA AGORA' }).click();
  await expect(radio).toBeVisible();
  await radio.evaluate(frame => frame.dataset.persistence = 'original');
  await page.getByRole('button', { name: 'Minimizar' }).click();
  await expect(radio).toBeHidden();
  await expect(radio).toHaveCount(1);
  await page.getByRole('button', { name: 'Expandir' }).click();
  await page.getByRole('link', { name: 'ASSISTA AGORA' }).click();
  await expect(page).toHaveURL(/\/tv-ao-vivo$/);
  await expect(page.locator('#tv-voxhd')).toBeVisible();
  await expect(camera.getByRole('heading', { name: 'Câmera ao vivo' })).toBeVisible();
  await expect(radio).toHaveAttribute('data-persistence', 'original');
  await expect(tv).toHaveCount(0);

  await page.getByRole('button', { name: 'ASSISTA AO VIVO' }).click();
  await expect(radio).toHaveCount(0);
  await expect(tv).toHaveAttribute('allowfullscreen', '');
  await expect(tv).toHaveAttribute('scrolling', 'no');
  await page.getByRole('button', { name: 'Tela cheia', exact: true }).click();
  await expect.poll(() => page.evaluate(() => document.fullscreenElement?.classList.contains('camera-frame'))).toBe(true);
  await page.evaluate(() => document.exitFullscreen());
  const status = page.locator('.live-video').getByRole('status');
  await expect(status).toHaveCount(0);
  await page.evaluate(() => window.dispatchEvent(new Event('offline')));
  await expect(status).toContainText('Conexão interrompida');
  await tv.evaluate(frame => frame.dataset.persistence = 'before-reload');
  await page.getByRole('button', { name: 'Recarregar player' }).click();
  await expect(tv).toBeVisible();
  await expect(tv).not.toHaveAttribute('data-persistence', 'before-reload');
  await camera.getByRole('button', { name: 'Assistir ao vivo', exact: true }).click();
  await expect(tv).toHaveCount(0);
  await expect(camera.locator('iframe')).toHaveAttribute('src', 'https://playerv.tvr.ovh/video-premium/video36282/true/false/');
  await page.getByRole('button', { name: 'Ouça ao vivo' }).click();
  await expect(camera.locator('iframe')).toHaveCount(0);
  await expect(radio).toBeVisible();
});
test('câmera só carrega após clique e controles da home usam o mesmo áudio persistente',async({page})=>{
  let cameraRequests=0;
  await page.route('https://playerv.tvr.ovh/**',route=>{cameraRequests++;return route.fulfill({contentType:'text/html',body:'<p>Player de teste</p>'});});
  const bytes=Buffer.alloc(44+8000*2*60);bytes.write('RIFF');bytes.writeUInt32LE(bytes.length-8,4);bytes.write('WAVEfmt ',8);bytes.writeUInt32LE(16,16);bytes.writeUInt16LE(1,20);bytes.writeUInt16LE(1,22);bytes.writeUInt32LE(8000,24);bytes.writeUInt32LE(16000,28);bytes.writeUInt16LE(2,32);bytes.writeUInt16LE(16,34);bytes.write('data',36);bytes.writeUInt32LE(bytes.length-44,40);
  await page.route('https://s1.dvr.ovh:6696/stream',route=>route.fulfill({contentType:'audio/wav',body:bytes}));
  await page.goto('/');await expect(page.locator('.camera-frame iframe')).toHaveCount(0);expect(cameraRequests).toBe(0);
  await page.getByRole('button',{name:'Assistir ao vivo'}).click();
  await expect(page.locator('.camera-frame iframe')).toHaveAttribute('src','https://playerv.tvr.ovh/video-premium/video36282/true/false/');
  await expect.poll(()=>cameraRequests).toBe(1);
  await page.getByRole('button',{name:'Fechar transmissão'}).click();await expect(page.locator('.camera-frame iframe')).toHaveCount(0);
  await expect(page.locator('audio')).toHaveCount(1);
  const audio=await page.locator('audio').elementHandle();
  await page.getByRole('button',{name:'Iniciar transmissão',exact:true}).click();
  await expect(page.locator('.radio-player [role="status"]')).toContainText('Você está ouvindo');
  await expect(page.getByRole('button',{name:'Pausar rádio',exact:true})).toBeVisible();
  await page.getByRole('slider',{name:'Volume da transmissão',exact:true}).fill('0.3');
  await expect(page.getByRole('slider',{name:'Volume',exact:true})).toHaveValue('0.3');
  await page.locator('.main-nav').getByRole('link',{name:'Notícias',exact:true}).click();
  await expect(page).toHaveURL(/\/noticias$/);
  expect(await audio!.evaluate(el=>el===document.querySelector('audio') && !(el as HTMLAudioElement).paused)).toBe(true);
});
test('pedido musical valida, persiste, limita spam e aparece apenas no painel autorizado',async({page,context})=>{
  await pool.query('DELETE FROM song_requests');await pool.query("DELETE FROM request_limits WHERE key LIKE 'song:%'");
  await page.goto('/');
  const form=page.locator('.song-form');
  await form.getByLabel('Seu nome',{exact:true}).fill('Ouvinte de teste');
  await form.getByLabel('Música / artista',{exact:true}).fill('Canção solicitada');
  await form.locator('[name="website"]').fill('bot');
  await form.getByRole('button',{name:'Pedir música'}).click();
  await expect(form.getByRole('alert')).toContainText('Aguarde');
  expect((await pool.query('SELECT count(*)::int AS total FROM song_requests')).rows[0].total).toBe(0);
  await form.locator('[name="website"]').fill('');
  await expect.poll(async()=>Date.now()-Number(await form.locator('[name="started_at"]').inputValue())).toBeGreaterThan(2100);
  for(let i=0;i<4;i++) {
    await form.getByLabel('Seu nome',{exact:true}).fill('Ouvinte de teste');await form.getByLabel('Música / artista',{exact:true}).fill(`Canção solicitada ${i}`);
    await form.getByRole('button',{name:'Pedir música'}).click();
    if(i<3)await expect(form.getByRole('status')).toContainText('Pedido recebido');else await expect(form.getByRole('alert')).toContainText('Limite de pedidos');
  }
  expect((await pool.query('SELECT count(*)::int AS total FROM song_requests')).rows[0].total).toBe(3);
  await page.goto('/admin/pedidos-musicais');await expect(page).toHaveURL(/\/admin\/login$/);
  await auth(context);await page.goto('/admin/pedidos-musicais');await expect(page.getByRole('cell',{name:'Canção solicitada 0',exact:true})).toBeVisible();
});
test('importador administrativo rejeita URL interna e não cria ou publica notícia',async({page,context})=>{
  await auth(context);
  const before=Number((await pool.query('SELECT count(*) FROM news')).rows[0].count);
  await page.goto('/admin/noticias/nova');await page.getByText('Importar matéria por URL',{exact:true}).click();
  await expect(page.getByRole('button',{name:'IMPORTAR PARA EDIÇÃO',exact:true})).toHaveAttribute('type','button');
  expect(await page.locator('.news-form').evaluate((form:HTMLFormElement)=>form.checkValidity())).toBe(false);
  expect(await page.getByLabel('URL da matéria',{exact:true}).evaluate((input:HTMLInputElement)=>input.form===document.querySelector('.news-form'))).toBe(false);
  await page.getByLabel('URL da matéria',{exact:true}).fill('http://127.0.0.1');page.once('dialog',dialog=>dialog.accept());
  await page.getByRole('button',{name:'IMPORTAR PARA EDIÇÃO',exact:true}).click();
  await expect(page.locator('.import-panel .form-error')).toContainText('bloqueado');
  await expect(page.getByLabel('Status',{exact:true})).toHaveValue('DRAFT');
  expect(Number((await pool.query('SELECT count(*) FROM news')).rows[0].count)).toBe(before);
});

test('manchete e cards secundários com capas horizontal, quadrada, vertical e ausente',async({page})=>{
 await pool.query("UPDATE news SET status='ARCHIVED'");
 const author=randomUUID();await pool.query("INSERT INTO authors(id,name,slug) VALUES($1,'Teste de proporções',$2)",[author,'proporcoes-'+author]);
 const shapes=[[1200,600],[600,600],[600,1200]];
 for(let i=0;i<4;i++){
  const id=randomUUID();
  await pool.query("INSERT INTO news(id,title,slug,body,author_id,status,published_at,cover_image) VALUES($1,$2,$3,'Teste local',$4,'PUBLISHED',now()-$5*interval '1 minute',$6)",[id,i===1?'Título longo para verificar a uniformidade visual dos cards mesmo com muitas palavras e várias linhas adicionais de conteúdo editorial':'Notícia '+(i+1),'proporcao-'+id,author,i,i<3?'/fixture-card-'+i+'.svg':'']);
 }
 await page.route('**/fixture-card-*.svg',route=>{
  const i=Number(route.request().url().match(/fixture-card-(\d)/)![1]);const [w,h]=shapes[i];
  return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'"><rect width="100%" height="100%" fill="#102a51"/><circle cx="50%" cy="50%" r="180" fill="#24d5ef"/><text x="50%" y="50%" text-anchor="middle" font-size="36">'+w+' × '+h+'</text></svg>'});
 });
 for(const width of [1440,768,390]){
  await page.setViewportSize({width,height:1000});await page.goto('/');
  await expect(page.locator('.home-news-card')).toHaveCount(4);
  await expect(page.locator('.home-news-placeholder')).toHaveCount(1);
  const cards=await page.locator('.home-latest .home-news-card').evaluateAll(els=>els.map(el=>{
   const box=el.getBoundingClientRect(),media=el.querySelector('.home-news-media')!.getBoundingClientRect();
   return {width:box.width,media:media.height,ratio:media.width/media.height};
  }));
  for(const c of cards) expect(c.ratio).toBeCloseTo(16/9,2);
  expect(cards[0].width).toBeGreaterThan(cards[1].width);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.screenshot({path:'test-results/news-uniform-'+width+'.png',fullPage:true});
 }
});

test('painel ordena blocos, fixa matérias e preenche as demais posições', async ({ page, context }) => {
  await auth(context);
  const author = randomUUID();
  const rows = Array.from({ length: 4 }, () => {
    const id = randomUUID();
    return { id, slug: `edicao-${id}` };
  });
  await pool.query("INSERT INTO authors(id,name,slug) VALUES($1,'Equipe de edição',$2)", [author, `edicao-${author}`]);
  for (const [index, article] of rows.entries()) {
    await pool.query(`INSERT INTO news(id,title,slug,body,author_id,status,published_at)
      VALUES($1,$2,$2,'Edição de teste',$3,'PUBLISHED',now()-$4*interval '1 minute')`, [article.id, article.slug, author, index]);
  }
  try {
    await page.goto('/admin/homepage');
    await page.getByLabel('Manchete principal').selectOption(rows[3].id);
    await page.getByLabel('Manchete secundária 2').selectOption(rows[2].id);
    await page.locator('[name="headlines-count"]').fill('3');
    await page.getByText('Mais notícias', { exact: true }).click();
    await page.locator('[name="latest-position"]').fill('5');
    await page.locator('[name="latest-count"]').fill('1');
    await page.locator('[name="latest-format"]').selectOption('horizontal');
    for (const input of await page.locator('input[name^="category-"][name$="-enabled"]').all()) {
      if (!(await input.isChecked())) continue;
      await input.locator('xpath=ancestor::details/summary').click();
      await input.uncheck();
    }
    await page.getByRole('button', { name: 'Salvar edição' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Edição salva' })).toBeVisible();
    await page.goto('/');
    await expect(page.locator('.edition-block').first()).toHaveClass(/home-all-news/);
    const links = page.locator('.portal-home .home-news-link');
    await expect(links).toHaveCount(4);
    await expect(links.nth(1)).toHaveAttribute('href', `/noticias/${rows[3].slug}`);
    await expect(links.nth(3)).toHaveAttribute('href', `/noticias/${rows[2].slug}`);
    expect(new Set(await links.evaluateAll(items => items.map(item => item.getAttribute('href')))).size).toBe(4);
  } finally {
    await pool.query("DELETE FROM settings WHERE key='HOME_EDITION'");
    await pool.query('DELETE FROM news WHERE author_id=$1', [author]);
    await pool.query('DELETE FROM authors WHERE id=$1', [author]);
  }
});

test('painel cadastra HLS, carrega sob demanda e fecha o vídeo ao iniciar o rádio', async ({ page, context }) => {
  await auth(context);
  const playlist = 'https://stream.example.test/biosfera/live.m3u8';
  const radio = 'https://stream.example.test/biosfera/radio';
  const segment = await readFile('tests/fixtures/live-segment.bin');
  let manifests = 0;
  let radioRequests = 0;
  await page.route(playlist, route => {
    manifests++;
    return route.fulfill({
      headers: { 'access-control-allow-origin': '*', 'content-type': 'application/vnd.apple.mpegurl' },
      body: '#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-TARGETDURATION:4\n#EXTINF:4.000,\nsegment.ts\n#EXT-X-ENDLIST\n',
    });
  });
  await page.route('https://stream.example.test/biosfera/segment.ts', route => route.fulfill({
    headers: { 'access-control-allow-origin': '*', 'content-type': 'video/mp2t' }, body: segment,
  }));
  await page.route(radio, route => { radioRequests++; return route.abort(); });
  await pool.query(`INSERT INTO live_streams(id,name,kind,protocol,public_url,position,visible,enabled)
    VALUES($1,'Rádio de teste','audio','audio',$2,50,true,true)`, [randomUUID(), radio]);
  try {
    await page.goto('/admin/transmissoes');
    await page.locator('summary').getByText('Adicionar transmissão', { exact: true }).click();
    await page.locator('details[open]').getByLabel('Nome', { exact: true }).fill('TV de teste');
    await page.locator('details[open]').getByLabel('Tipo e formato').selectOption('hls');
    await page.locator('details[open]').getByLabel('URL pública HTTPS').fill(playlist);
    await page.getByRole('button', { name: 'Adicionar transmissão' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Transmissão salva' })).toBeVisible();
    await page.goto('/');
    await page.getByLabel('Fonte de vídeo').selectOption({ label: 'TV de teste' });
    await page.locator('.home-radio').getByLabel('Fonte de áudio').selectOption({ label: 'Rádio de teste' });
    expect(manifests).toBe(0);
    expect(radioRequests).toBe(0);
    await page.getByRole('button', { name: 'Assistir ao vivo' }).click();
    await expect(page.locator('.live-video').getByRole('status')).toHaveText('Você está assistindo ao vivo.');
    expect(manifests).toBe(1);
    await page.getByRole('button', { name: 'Iniciar transmissão', exact: true }).click();
    await expect.poll(() => radioRequests).toBeGreaterThan(0);
    await expect(page.locator('.live-video video')).toBeHidden();
    await expect(page.locator('.live-video video')).not.toHaveAttribute('src', /.+/);
  } finally {
    await pool.query('DELETE FROM live_streams WHERE public_url=ANY($1::text[])', [[playlist, radio]]);
  }
});
