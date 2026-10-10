// Smoke test do Ponto Digital em DOM simulado.
// Foco: a política de localização (bloqueia com rede, libera sem rede) e a
// proteção contra registro duplo. O 【0】 cobre a parte do offline que pode
// derrubar o app inteiro — a lib do CDN que não carrega.
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');
require('fake-indexeddb/auto');

const ROOT = path.join(__dirname, '..');
let html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

// Tira o <script src> do CDN e põe um stub do face-api no lugar.
html = html.replace(/<script src="https:\/\/cdn\.jsdelivr[^"]*"><\/script>/, `<script>
  window.faceapi = {
    TinyFaceDetectorOptions: function(){},
    LabeledFaceDescriptors: function(l,d){this.label=l;this.descriptors=d;},
    FaceMatcher: function(){ this.findBestMatch = () => ({label:'unknown', distance:1}); },
    // Quadros da câmera, controlados pelo teste com window.__setDets([...]).
    detectAllFaces: () => ({ withFaceLandmarks: () => ({ withFaceDescriptors: async () => window.__dets || [] }) }),
    nets: {
      tinyFaceDetector:     { loadFromUri: async()=>{} },
      faceLandmark68TinyNet:{ loadFromUri: async()=>{} },
      faceRecognitionNet:   { loadFromUri: async()=>{} },
    },
  };
  window.__dets = [];
  window.__setDets = d => { window.__dets = d; };
</script>`);

// Gancho de teste: expõe as variáveis léxicas do script principal.
html = html.replace('</body>', `<script>
  window.__t = {
    get curMatch(){return curMatch}, set curMatch(v){curMatch=v},
    get geoOk(){return geoOk},
    get semRede(){return semRede},
    get coolUntil(){return coolUntil}, set coolUntil(v){coolUntil=v},
    set geoLast(v){geoLast=v},          // envelhece o último fix sem esperar 90 s
    set netAt(v){netAt=v},              // invalida o veredito de rede guardado
    get punching(){return punching},
    get ultimoMatch(){return ultimoMatch}, set ultimoMatch(v){ultimoMatch=v},
    get RECONHECIDO_MS(){return RECONHECIDO_MS}, detectOnce,
    get OPTS(){return OPTS},            // criado só depois dos modelos (offline)
    get minHours(){return minHours}, get jornadaH(){return jornadaH},
    get minEntre(){return minEntre}, get pausaMax(){return pausaMax},
    set regDescs(v){regDescs=v}, set regThumbs(v){regThumbs=v},
    podeRegistrar, temRede, userPorNome, saveSettings, saveUser,
    doPunch, setPunchBtn, dbAll, dbPut, getCfg, setCfg, onGeoErr, onGeoOk, showGpsModal,
  };
</script></body>`);

// ── Estado controlável do aparelho ───────────────────────────────────────────
let geoMode = 'off';   // 'off' = sem fix (code 2) | 'ok' = localização funcionando
let netMode = true;    // navigator.onLine — o que o navegador ACHA da rede
let fetchOk = true;    // se a sondagem de rede realmente completa
const POS = { coords:{ latitude:-19.9167, longitude:-43.9345, accuracy:12 } };

function geoImpl(ok, err) {
  if (geoMode === 'ok') { setTimeout(()=>ok(POS), 0); return; }
  setTimeout(()=>err({ code:2, message:'Position unavailable' }), 0);
}

const vc = new VirtualConsole();
const erros = [];
vc.on('jsdomError', e => erros.push(String(e.message || e)));
vc.on('error', (...a) => erros.push('console.error: ' + a.join(' ')));

const dom = new JSDOM(html, {
  runScripts: 'dangerously',
  pretendToBeVisual: true,
  url: 'http://localhost:8765/',
  virtualConsole: vc,
  beforeParse(w) {
    w.indexedDB = global.indexedDB;
    w.IDBKeyRange = global.IDBKeyRange;
    Object.defineProperty(w.navigator, 'geolocation', {
      value: {
        getCurrentPosition: geoImpl,
        watchPosition: (ok, err) => { geoImpl(ok, err); return 1; },
        clearWatch: () => {},
      }, configurable: true,
    });
    Object.defineProperty(w.navigator, 'mediaDevices', {
      value: { getUserMedia: async () => { throw new Error('sem câmera no teste'); } },
      configurable: true,
    });
    Object.defineProperty(w.navigator, 'onLine', { get: () => netMode, configurable: true });
    w.fetch = () => fetchOk
      ? Promise.resolve({ ok:true, json: async () => ({ ok:true, saved:0 }) })
      : Promise.reject(new Error('sem rede'));
    w.matchMedia = () => ({ matches:false, addListener(){}, removeListener(){}, addEventListener(){}, removeEventListener(){} });
  },
});

const w = dom.window;
const $ = id => w.document.getElementById(id);
const sleep = ms => new Promise(r => setTimeout(r, ms));

// Recua no tempo a marcação mais recente. A regra de entrada/saída conta os
// intervalos pelo relógio real; em vez de esperar 5 min, o teste envelhece o
// registro no banco — do jeito que ele estaria depois desse tempo.
async function envelhece(minutos) {
  const regs = await w.__t.dbAll('punches');
  const r = regs[regs.length - 1];
  r.timestamp = new Date(new Date(r.timestamp).getTime() - minutos * 60e3).toISOString();
  await w.__t.dbPut('punches', r);
}

let falhas = 0;
function ok(cond, nome, extra='') {
  console.log((cond ? '  ✅ ' : '  ❌ ') + nome + (cond ? '' : '  → ' + extra));
  if (!cond) falhas++;
}

(async () => {
  await sleep(900);   // deixa init() rodar

  console.log('\n【0】 Carregamento — a lib do CDN não pode derrubar o app');
  ok($('loading').style.display === 'none', 'tela de carregamento sai',
     $('loading').style.display);
  ok(w.__t.OPTS !== null, 'OPTS é criado depois dos modelos, não no topo do script');

  console.log('\n【1】 COM rede + localização desligada — deve travar o registro');
  ok($('gpsModal').classList.contains('on'), 'modal central de localização aparece',
     'classes=' + $('gpsModal').className);
  ok($('gpsTitle').textContent.includes('desligada'), 'título diz "Localização desligada"',
     $('gpsTitle').textContent);
  ok(w.__t.geoOk === false, 'geoOk = false');
  ok(w.__t.semRede === false, 'semRede = false (o aparelho tem rede)');
  ok(w.__t.podeRegistrar() === false, 'podeRegistrar() = false');
  ok(!$('geoWarn').classList.contains('on'), 'aviso amarelo NÃO aparece — aqui é bloqueio');

  // Simula rosto reconhecido e pede o estado do botão.
  w.__t.curMatch = { name:'Maria Silva', distance:0.3 };
  await w.__t.setPunchBtn(w.__t.curMatch);
  ok($('btnPunch').disabled === true, 'botão de ponto fica desabilitado');
  ok($('btnPunch').textContent.includes('Ative a localização'), 'botão pede para ativar a localização',
     $('btnPunch').textContent);

  await w.__t.doPunch();
  await sleep(300);
  let regs = await w.__t.dbAll('punches');
  ok(regs.length === 0, 'doPunch() NÃO grava nada com localização desligada',
     'gravou ' + regs.length);

  console.log('\n【2】 Localização LIGADA — deve liberar e gravar com coordenadas');
  geoMode = 'ok';
  await w.__t.setCfg('loc', 'Fazenda Exemplo');
  w.__t.onGeoOk({ coords: POS.coords });
  ok(w.__t.geoOk === true, 'geoOk = true após um fix válido');
  ok(!$('gpsModal').classList.contains('on'), 'modal some sozinho');

  await w.__t.setPunchBtn(w.__t.curMatch);
  ok($('btnPunch').disabled === false, 'botão libera');
  ok($('btnPunch').textContent.includes('Registrar Entrada'), 'primeiro registro do dia é Entrada',
     $('btnPunch').textContent);

  await w.__t.doPunch();
  await sleep(300);
  regs = await w.__t.dbAll('punches');
  ok(regs.length === 1, 'gravou 1 registro', 'gravou ' + regs.length);
  const r = regs[0] || {};
  ok(r.type === 'entry', 'tipo = entry', r.type);
  ok(r.lat === -19.916700 && r.lon === -43.934500, 'lat/lon gravados', r.lat + ',' + r.lon);
  ok(r.accuracy === 12, 'precisão gravada', r.accuracy);
  ok(r.locationName === 'Fazenda Exemplo', 'nome do local gravado', r.locationName);
  ok(r.synced === false, 'marcado como pendente de envio');

  console.log('\n【3】 Toque duplo — a carência precisa segurar');
  await w.__t.doPunch();                      // segundo toque imediato
  await sleep(300);
  regs = await w.__t.dbAll('punches');
  ok(regs.length === 1, 'segundo toque imediato é ignorado', 'agora há ' + regs.length);
  await w.__t.setPunchBtn(w.__t.curMatch);
  ok($('btnPunch').disabled === true && /aguarde/.test($('btnPunch').textContent),
     'botão mostra a carência', $('btnPunch').textContent);

  console.log('\n【3b】 Intervalo entre a entrada e a saída — a trava da regra, não a carência');
  // Passada a carência de 8 s, a pessoa ainda está na frente da câmera. É o
  // intervalo curto (5 min) que impede a saída de fechar a jornada recém-aberta.
  w.__t.coolUntil = 0;
  await w.__t.setPunchBtn(w.__t.curMatch);
  ok($('btnPunch').disabled === true, 'saída logo depois da entrada fica travada');
  ok(/Entrada já registrada/.test($('btnPunch').textContent) && /libera em/.test($('btnPunch').textContent),
     'o botão explica qual marcação está segurando', $('btnPunch').textContent);
  await w.__t.doPunch();
  await sleep(300);
  regs = await w.__t.dbAll('punches');
  ok(regs.length === 1, 'doPunch() respeita a trava mesmo chamado direto', 'há ' + regs.length);

  await envelhece(30);          // meia hora depois…
  await w.__t.setPunchBtn(w.__t.curMatch);
  ok($('btnPunch').disabled === false && /Registrar Saída/.test($('btnPunch').textContent),
     'meia hora depois, oferece a Saída', $('btnPunch').textContent);

  console.log('\n【4】 SEM rede + sem localização — libera, mas sem coordenadas');
  geoMode = 'off';  netMode = false;  fetchOk = false;
  w.__t.coolUntil = 0;          // dispensa a carência do teste anterior
  w.__t.geoLast   = 0;          // envelhece o fix de 【2】
  w.__t.netAt     = 0;
  w.__t.onGeoErr({ code:2, message:'Position unavailable' });
  await sleep(200);
  ok(w.__t.geoOk === false && w.__t.semRede === true, 'entra no estado "sem rede"',
     `geoOk=${w.__t.geoOk} semRede=${w.__t.semRede}`);
  ok(w.__t.podeRegistrar() === true, 'podeRegistrar() = true');
  ok(!$('gpsModal').classList.contains('on'), 'modal bloqueante NÃO sobe');
  ok($('geoWarn').classList.contains('on'), 'aviso amarelo aparece na tela');

  await w.__t.setPunchBtn(w.__t.curMatch);
  ok($('btnPunch').disabled === false, 'botão libera mesmo sem localização');
  ok(/sem localização/.test($('btnPunch').textContent), 'botão avisa que vai sem localização',
     $('btnPunch').textContent);
  ok($('btnPunch').className.includes('nogeo'), 'botão usa a cor de alerta',
     $('btnPunch').className);

  await w.__t.doPunch();
  await sleep(400);
  regs = await w.__t.dbAll('punches');
  ok(regs.length === 2, 'gravou o 2º registro', 'há ' + regs.length);
  const r2 = regs[1] || {};
  ok(r2.type === 'exit', 'o 2º registro é a Saída da jornada aberta', r2.type);
  ok(r2.lat === null && r2.lon === null, 'gravado sem coordenadas', r2.lat + ',' + r2.lon);
  ok(r2.semLocal === true, 'marcado com semLocal', r2.semLocal);
  ok(r2.timestamp && r2.locationName === 'Fazenda Exemplo', 'horário e local continuam valendo');

  console.log('\n【5】 Permissão NEGADA sem rede — bloqueia mesmo assim');
  w.__t.coolUntil = 0;
  w.__t.onGeoErr({ code:1, message:'User denied Geolocation' });
  await sleep(200);
  ok(w.__t.semRede === false, 'a exceção do modo sem rede não vale para permissão negada');
  ok(w.__t.podeRegistrar() === false, 'podeRegistrar() = false');
  ok($('gpsModal').classList.contains('on'), 'modal sobe de novo');
  ok($('gpsTitle').textContent.includes('bloqueada'), 'texto muda para permissão negada',
     $('gpsTitle').textContent);
  ok(/Android|iPhone/.test($('gpsHelp').textContent), 'mostra o passo a passo do aparelho');
  ok(!$('geoWarn').classList.contains('on'), 'aviso amarelo some');

  await w.__t.doPunch();
  await sleep(300);
  regs = await w.__t.dbAll('punches');
  ok(regs.length === 2, 'nada foi gravado com a permissão negada', 'há ' + regs.length);

  console.log('\n【6】 navigator.onLine mente — a sondagem desempata');
  await w.__t.setCfg('webhook', 'https://script.google.com/macros/s/AKfake/exec');
  netMode = true;   // o navegador diz que há rede…
  fetchOk = false;  // …mas nada trafega (Wi-Fi sem internet, zona morta)
  w.__t.coolUntil = 0;
  w.__t.geoLast   = 0;
  w.__t.netAt     = 0;
  await envelhece(10);          // a volta do intervalo só libera passados 5 min
  ok((await w.__t.temRede()) === false, 'temRede() confia na sondagem, não no onLine');
  w.__t.netAt = 0;
  w.__t.onGeoErr({ code:2, message:'Position unavailable' });
  await sleep(300);
  ok(w.__t.semRede === true, 'libera o registro apesar de onLine=true');
  await w.__t.doPunch();
  await sleep(400);
  regs = await w.__t.dbAll('punches');
  ok(regs.length === 3, 'gravou o 3º registro', 'há ' + regs.length);
  ok((regs[2]||{}).lat === null, '3º registro também sem coordenadas');
  ok((regs[2]||{}).type === 'entry', '3º registro é a volta do intervalo: Entrada', (regs[2]||{}).type);

  console.log('\n【8】 Configurações da jornada — validação e persistência');
  const cfgs = () => [w.__t.minHours, w.__t.jornadaH, w.__t.minEntre, w.__t.pausaMax].join('/');
  ok(cfgs() === '12/16/5/4', 'padrões: 12h / 16h / 5min / 4h', cfgs());
  $('cfgMinH').value = '10'; $('cfgJornada').value = '20'; $('cfgMinEntre').value = '3'; $('cfgPausa').value = '2';
  await w.__t.saveSettings();
  ok(cfgs() === '10/20/3/2', 'salvar aplica os quatro valores na hora', cfgs());
  ok(await w.__t.getCfg('minhours') === 10 && await w.__t.getCfg('jornadah') === 20 &&
     await w.__t.getCfg('minentre') === 3 && await w.__t.getCfg('pausah') === 2,
     'e grava em cfg com as mesmas chaves do ponto2');
  $('cfgJornada').value = '30';                 // fora da faixa
  await w.__t.saveSettings();
  ok(w.__t.jornadaH === 20, 'valor fora da faixa é recusado sem tocar no que estava', w.__t.jornadaH);
  $('cfgMinH').value = ''; $('cfgJornada').value = ''; $('cfgMinEntre').value = ''; $('cfgPausa').value = '';
  await w.__t.saveSettings();
  ok(cfgs() === '12/16/5/4', 'campo em branco volta ao padrão', cfgs());

  console.log('\n【9】 Cadastro — plantão');
  // Sem a caixa de visitante: este app roda no celular de cada um, na lavoura —
  // não há totem nem gente de fora passando na frente da câmera.
  ok($('regBlocked') === null, 'a raiz não tem a caixa de visitante');
  w.__t.regDescs  = [[0.1, 0.2, 0.3]];
  w.__t.regThumbs = ['data:,'];
  $('regName').value = 'Lincon'; $('regPlantao').checked = true;
  await w.__t.saveUser();
  w.__t.regDescs  = [[0.5, 0.5, 0.5]];
  w.__t.regThumbs = ['data:,'];
  $('regName').value = 'Beto'; $('regPlantao').checked = false;
  await w.__t.saveUser();
  const lincon = w.__t.userPorNome('Lincon'), beto = w.__t.userPorNome('Beto');
  ok(lincon && lincon.plantao === true, 'plantão gravado no cadastro',
     JSON.stringify(lincon && {plantao: lincon.plantao}));
  ok(beto && beto.plantao === false, 'sem a caixa, fica como funcionário comum',
     JSON.stringify(beto && {plantao: beto.plantao}));
  ok(/tag-plantao/.test($('userList').innerHTML), 'a lista mostra a etiqueta plantão');
  ok(!$('modalReg').classList.contains('on'), 'modal fecha depois de salvar');

  console.log('\n【11】 Reconhecimento não pisca');
  // O rosto falha em quadros isolados (piscada, cabeça virada, luz, aparelho
  // lento). Antes, cada falha chamava setPunchBtn(null) e o botão acendia e
  // apagava a cada 600 ms — o dedo chegava nele já desabilitado (relatado em
  // campo, 10/10/2026). O reconhecimento passa a valer por RECONHECIDO_MS.
  $('overlay').getContext = () => ({ clearRect(){}, strokeRect(){}, strokeStyle:'', lineWidth:0 });
  w.__t.coolUntil = 0;
  w.__setDets([]);                                   // nenhum rosto neste quadro
  w.__t.curMatch = { name:'Lincon', distance:0.3, plantao:true };
  w.__t.ultimoMatch = Date.now();
  $('btnPunch').textContent = 'botão de pé';         // se o loop derrubar, isto some
  await w.__t.detectOnce();
  ok($('btnPunch').textContent === 'botão de pé' && w.__t.curMatch !== null,
     'falha de um quadro não derruba o botão', $('btnPunch').textContent);
  w.__t.ultimoMatch = Date.now() - (w.__t.RECONHECIDO_MS + 100);
  await w.__t.detectOnce();
  ok(w.__t.curMatch === null && $('btnPunch').textContent === 'Aguardando rosto…',
     'passado o prazo sem rosto, o botão volta a esperar', $('btnPunch').textContent);

  console.log('\n【10】 Altura da tela e recortes do aparelho');
  // jsdom não faz layout: o que dá para garantir é que as regras que fazem o
  // botão caber continuem no arquivo. Elas saíram de um caso real (09/10/2026):
  // em alguns celulares o botão de registrar ficava fora da área visível,
  // abaixo da faixa do relógio, sem como rolar até ele.
  const SRC = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  ok(/viewport-fit=cover/.test(SRC), 'viewport-fit=cover — sem ele env(safe-area-*) é sempre 0');
  ok(/\.view\{[^}]*height:100dvh/.test(SRC), '.view mede 100dvh (acompanha a barra do navegador)');
  ok(/html\.h-medida \.view\{height:var\(--app-h\)\}/.test(SRC), 'plano B --app-h para navegador sem dvh');
  ok(/CSS\.supports\('height', '100dvh'\)/.test(SRC), '… e o JS que mede só entra quando dvh falta');
  ok(/\.punch-panel\{[^}]*env\(safe-area-inset-bottom/.test(SRC), 'painel do botão respeita a barra de gestos');
  ok(/\.hdr\{[^}]*env\(safe-area-inset-top/.test(SRC), 'cabeçalho respeita o recorte do topo (notch em paisagem)');
  ok(/status-bar-style" content="default"/.test(SRC), 'status bar do iPhone opaca: o conteúdo não passa por baixo do relógio');
  ok(/\.cam-wrap\{[^}]*min-height:0/.test(SRC), 'a câmera é quem encolhe quando a tela é curta');

  console.log('\n【7】 Erros de JavaScript');
  ok(erros.length === 0, 'nenhum erro no console', erros.join(' | '));

  console.log('\n' + (falhas ? `❌ ${falhas} falha(s)` : '✅ todos os testes passaram'));
  process.exit(falhas ? 1 : 0);
})();
