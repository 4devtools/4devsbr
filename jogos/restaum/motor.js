/* Resta Um: dica em Web Worker (o resolvedor pode levar alguns segundos no tabuleiro clássico).
   Recebe { id, hist: [pinos iniciais, depois de cada pulo…] } e responde:
   { pulo: [de, para] }       há saída para 1 pino daqui; este é o próximo pulo
   { voltar: k }              daqui não dá; desfazendo k pulos dá
   { tempo: true }            não deu para calcular a tempo */
self.window = self;
importScripts('tabuleiros.js');
onmessage = e => {
  const { id, hist } = e.data, R = self.RESTAUM, B = R.prepara(R.TABS.find(T => T.id === id)), fim = Date.now() + 5000;
  for (let k = 0; k < hist.length; k++) {
    const s = R.resolve(B, hist[hist.length - 1 - k], Math.max(300, fim - Date.now()));
    if (s === undefined) { postMessage({ tempo: true }); return; }
    if (s) { postMessage(k ? { voltar: k } : { pulo: s[0] }); return; }
  }
  postMessage({ tempo: true });
};
