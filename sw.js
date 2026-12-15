// Aplicativo desativado: este service worker só existe para se remover.
// NÃO apagar o arquivo: com 404 aqui, o aparelho que já tinha o app instalado
// continuaria com o service worker antigo e abriria a versão antiga sem internet.

// O Cache Storage é compartilhado por todo o domínio github.io da conta:
// apaga só os caches deste app.
const MEUS = /^ponto-(app-|lib-)?v\d+$/;

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => MEUS.test(k)).map(k => caches.delete(k)));
    await self.clients.claim();
    const abertas = await self.clients.matchAll({type: 'window'});
    await self.registration.unregister();
    // Recarrega o app antigo que tiver ficado aberto, para mostrar o aviso.
    await Promise.allSettled(abertas.map(c => c.navigate(c.url)));
  })());
});
