// Confere a página de aviso da raiz e do ponto2 (apps desativados): mostra a
// mensagem, envia o que ficou pendente no aparelho e não perde nada se falhar.
const fs = require('fs'), path = require('path'), vm = require('vm');
const { JSDOM } = require('jsdom');
const { IDBFactory } = require('fake-indexeddb');

let falhas = 0;
const ok = (c, m) => { console.log((c ? '  ok  ' : 'FALHA ') + m); if (!c) falhas++; };
const espera = () => new Promise(r => setTimeout(r, 150));
const pede = q => new Promise((r, j) => { q.onsuccess = () => r(q.result); q.onerror = () => j(q.error); });

async function cenario(dir, banco, {punches, webhook, resposta}) {
  const idb = new IDBFactory();
  if (punches) {
    const q = idb.open(banco, 1);
    q.onupgradeneeded = () => {
      q.result.createObjectStore('punches', {keyPath: 'id'});
      q.result.createObjectStore('cfg', {keyPath: 'k'});
    };
    const db = await pede(q);
    for (const p of punches) await pede(db.transaction('punches', 'readwrite').objectStore('punches').put(p));
    if (webhook) await pede(db.transaction('cfg', 'readwrite').objectStore('cfg').put({k: 'webhook', v: webhook}));
    db.close();
  }
  const envios = [];
  const html = fs.readFileSync(path.join(__dirname, '..', dir, 'index.html'), 'utf8');
  const dom = new JSDOM(html, {runScripts: 'dangerously', url: 'https://exemplo.test/', beforeParse(w) {
    w.indexedDB = idb;
    w.console.warn = () => {};
    w.fetch = async (url, o) => { envios.push({url, records: JSON.parse(o.body).records}); return resposta(); };
  }});
  await espera();
  let salvos = null;
  if (punches) {
    const db = await pede(idb.open(banco));
    salvos = await pede(db.transaction('punches').objectStore('punches').getAll());
  }
  return {texto: dom.window.document.querySelector('main').textContent,
          aviso: dom.window.document.getElementById('envio').textContent,
          envios, salvos, bancos: await idb.databases()};
}

async function swSeRemove(dir, meus) {
  const h = {}, apagados = [], alheios = ['outro-app-v1', 'ponto-novo-v1'];
  let removido = false, recarregou = '';
  const self = {
    addEventListener: (t, f) => { h[t] = f; }, skipWaiting() {},
    clients: {claim: async () => {}, matchAll: async () => [{url: 'u', navigate: async u => { recarregou = u; }}]},
    registration: {unregister: async () => { removido = true; }},
  };
  const caches = {keys: async () => meus.concat(alheios), delete: async k => { apagados.push(k); }};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', dir, 'sw.js'), 'utf8'), {self, caches, Promise});
  let p; h.activate({waitUntil: x => { p = x; }}); await p;
  ok(removido && recarregou === 'u' && !h.fetch, 'service worker se remove e recarrega a aba');
  ok(apagados.join() === meus.join(), 'apaga só os caches deste app');
}

(async () => {
  const URL_CFG = 'https://webhook.test/exec';
  const pend = () => [{id: 1, userName: 'A', synced: true}, {id: 2, userName: 'B', synced: false}];
  const bom = async () => ({json: async () => ({ok: true})});
  for (const [dir, banco, meus] of [['', 'PontoDigital', ['ponto-v4', 'ponto-app-v15', 'ponto-lib-v1']],
                                    ['ponto2', 'PontoSaida', ['ponto-saida-v14']]]) {
    console.log('\n' + (dir || 'raiz'));
    let r = await cenario(dir, banco, {resposta: bom});
    ok(r.texto.includes('Este aplicativo não está mais em uso'), 'mostra a mensagem');
    ok(!r.envios.length && !r.aviso && !r.bancos.length, 'aparelho novo: nada enviado, nenhum banco criado');

    r = await cenario(dir, banco, {punches: pend(), webhook: URL_CFG, resposta: bom});
    ok(r.envios.length === 1 && r.envios[0].url === URL_CFG && r.envios[0].records.map(p => p.id).join() === '2', 'envia só o pendente');
    ok(r.salvos.length === 2 && r.salvos.every(p => p.synced), 'marca como enviado, sem apagar');

    for (const [nome, resposta] of [['sem rede', async () => { throw new Error('rede'); }],
                                    ['erro do servidor', async () => ({json: async () => ({ok: false})})]]) {
      r = await cenario(dir, banco, {punches: pend(), webhook: URL_CFG, resposta});
      ok(r.salvos[1].synced === false && r.aviso.includes('ainda não enviados'), nome + ': continua pendente e avisa');
    }

    r = await cenario(dir, banco, {punches: pend(), resposta: bom});
    ok(dir ? r.envios.length === 1 && r.envios[0].url.startsWith('https://script.google.com/')
           : !r.envios.length && r.aviso.includes('ainda não enviados'), 'sem webhook configurado: ' + (dir ? 'usa o padrão' : 'avisa'));
    await swSeRemove(dir, meus);
  }
  console.log(falhas ? `\n${falhas} falha(s)` : '\nTudo certo');
  process.exit(falhas ? 1 : 0);
})();
