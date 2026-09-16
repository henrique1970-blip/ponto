// Testa o cálculo da página calculos/index.html em jsdom, com marcações
// sintéticas. O que importa: o pareamento é pela coluna Tipo, em ordem
// cronológica, atravessando o dia civil — foi a troca dessa regra (o script
// original pareava pela ordem dentro do dia) que corrigiu o turno da noite,
// a entrada dupla e o corte de meia-noite. Cada bloco reproduz um caso que
// saiu errado na planilha real em 16/09/2026.
const { JSDOM } = require('jsdom');
const fs = require('fs');
const path = require('path');

const html = fs.readFileSync(path.join(__dirname, '..', 'calculos', 'index.html'), 'utf8')
  .replace(/<script src="[^"]+"><\/script>/g, '');            // sem CDN no teste
const w = new JSDOM(html, { runScripts: 'outside-only', url: 'http://localhost/' }).window;
w.XLSX = {};
w.eval(html.match(/<script>([\s\S]*)<\/script>/)[1]);
const calcularDias = w.eval('calcularDias'), linhaArray = w.eval('linhaArray');

let falhas = 0;
function ok(cond, msg) { console.log((cond ? '  ok    ' : '  FALHA ') + msg); if (!cond) falhas++; }
// 'E 2026-09-03 17:30' → registro
const R = (...m) => m.map(s => { const [t, dia, hora] = s.split(' '); return { nome: 'Ana', tipo: t === 'E' ? 'Entrada' : t === 'S' ? 'Saída' : '', dia, hora: hora + ':00' }; });
const linha = (regs, dia) => { const l = calcularDias(regs).find(x => x.dia === dia); return l ? linhaArray(l) : null; };
const horas = l => l.slice(8, 12).join(' ');   // total extra50 extra100 noturno

console.log('【1】 dia comum');
{
  const l = linha(R('E 2026-09-01 07:00', 'S 2026-09-01 11:30', 'E 2026-09-01 13:00', 'S 2026-09-01 18:30'), '2026-09-01');
  ok(l.slice(2, 6).join(' ') === '07:00 11:30 13:00 18:30' && horas(l) === '10:00 02:00 00:00 00:00', '10h, 2h a 50%');
}

console.log('【2】 turno da noite atravessando o dia (Jhonata 03→04/09)');
{
  const regs = R('E 2026-09-03 17:30', 'S 2026-09-03 22:36', 'E 2026-09-03 23:05', 'S 2026-09-04 03:55',
                 'E 2026-09-04 17:36', 'S 2026-09-04 23:31', 'E 2026-09-04 23:59', 'S 2026-09-05 08:29');
  const l3 = linha(regs, '2026-09-03'), l4 = linha(regs, '2026-09-04'), l5 = linha(regs, '2026-09-05');
  ok(l3.slice(2, 6).join(' ') === '17:30 22:36 23:05 03:55+' && horas(l3) === '09:56 01:56 00:00 06:26', 'dia 03: a saída 03:55 do dia 04 fecha a entrada 23:05; noturno 1:36 + 4:50');
  ok(horas(l4) === '14:25 06:25 00:00 07:32', 'dia 04: 17:36–23:31 + 23:59–08:29 = 14:25');
  ok(l5 === null, 'dia 05 não ganha linha: a saída 08:29 é do dia 04');
}

console.log('【3】 corte de meia-noite (Leonardo 14→15/09)');
{
  const regs = R('E 2026-09-14 17:55', 'S 2026-09-14 23:59', 'E 2026-09-15 00:05', 'S 2026-09-15 07:14');
  const l = linha(regs, '2026-09-14');
  ok(l.slice(2, 6).join(' ') === '17:55 23:59 +00:05 07:14', 'as duas metades na mesma linha, a segunda marcada com +');
  ok(horas(l) === '13:13 05:13 00:00 07:54', '13:13 no dia 14, 5:13 a 50% (antes: duas metades < 8h, extra zero); noturno 2:59 + 4:55');
  ok(linha(regs, '2026-09-15') === null, 'dia 15 sem linha própria');
  // volta 5h depois: já é outro dia de trabalho
  const l2 = calcularDias(R('E 2026-09-14 17:55', 'S 2026-09-14 23:59', 'E 2026-09-15 05:00', 'S 2026-09-15 09:00'));
  ok(l2.length === 2 && l2[1].dia === '2026-09-15', 'pausa maior que PAUSA_H abre outro dia');
}

console.log('【4】 toque duplo e entrada dupla');
{
  const l = linha(R('E 2026-09-02 07:03', 'S 2026-09-02 11:40', 'E 2026-09-02 12:12', 'S 2026-09-02 12:12', 'S 2026-09-02 18:02'), '2026-09-02');
  ok(l.slice(2, 6).join(' ') === '07:03 11:40 12:12 18:02' && l[8] === '10:27' && /repetida 12:12/.test(l[12]), 'E12:12 S12:12: a segunda é ignorada e 18:02 fecha a tarde (Adailson)');
  const i = linha(R('E 2026-09-16 06:59', 'E 2026-09-16 07:36', 'S 2026-09-16 11:17', 'E 2026-09-16 12:10'), '2026-09-16');
  ok(i.slice(2, 4).join(' ') === '07:36 11:17' && i[8] === '03:41' && /entrada 06:59 sem saída/.test(i[12]) && /entrada 12:10 sem saída/.test(i[12]), 'E E S E: pareia 07:36–11:17, as outras viram aviso (Ivan)');
  const s = linha(R('S 2026-09-09 07:17', 'E 2026-09-09 17:31', 'S 2026-09-09 23:17'), '2026-09-09');
  ok(/saída 07:17 sem entrada/.test(s[12]) && s[8] === '05:46', 'saída sem entrada vira aviso e não conta');
}

console.log('【5】 domingo e feriado a 100%');
{
  ok(horas(linha(R('E 2026-09-06 08:00', 'S 2026-09-06 12:00'), '2026-09-06')) === '04:00 00:00 04:00 00:00', 'domingo');
  ok(horas(linha(R('E 2026-09-07 08:00', 'S 2026-09-07 20:00'), '2026-09-07')) === '12:00 00:00 12:00 00:00', 'feriado 07/09: tudo a 100%, nada a 50%');
}

console.log('【6】 planilha sem coluna Tipo alterna na ordem do dia');
{
  const l = linha(R('? 2026-09-01 07:00', '? 2026-09-01 12:00', '? 2026-09-01 13:00', '? 2026-09-01 17:00'), '2026-09-01');
  ok(l.slice(2, 6).join(' ') === '07:00 12:00 13:00 17:00' && l[8] === '09:00', 'dois pares, 9h');
}

console.log('【7】 mais de três jornadas');
{
  const l = linha(R('E 2026-09-01 06:00', 'S 2026-09-01 08:00', 'E 2026-09-01 09:00', 'S 2026-09-01 11:00',
                    'E 2026-09-01 12:00', 'S 2026-09-01 14:00', 'E 2026-09-01 15:00', 'S 2026-09-01 18:00'), '2026-09-01');
  ok(l[8] === '09:00' && /15:00–18:00 somada/.test(l[12]), 'a 4ª entra no total e vai para Obs');
}

console.log('【7b】 entrada esquecida e formato acima de 99h');
{
  const l = calcularDias(R('E 2026-09-04 17:58', 'S 2026-09-05 11:08', 'E 2026-09-05 13:00', 'S 2026-09-05 17:00'));
  const l4 = l.find(x => x.dia === '2026-09-04'), l5 = l.find(x => x.dia === '2026-09-05');
  ok(l4.total === 0 && /entrada 17:58 sem saída/.test(l4.obs), 'par de 17h10 não é jornada: entrada vira aviso');
  ok(l5.total === 4 && /saída 11:08 sem entrada/.test(l5.obs), '… e a saída também; a tarde conta normal');
  ok(w.eval('hhmm')(105.5667) === '105:34', 'hhmm não corta 105h em "05"');
  const m = calcularDias(R('E 2026-09-11 19:08', 'S 2026-09-12 07:02', 'E 2026-09-12 07:07', 'S 2026-09-12 15:49'))[0];
  ok(m.total > 20 && /mais de 16h no dia/.test(m.obs), 'dia de trabalho > 16h ganha aviso');
}

console.log('【8】 consulta: continuação não é falta, dia vazio é');
{
  const regs = R('E 2026-09-14 17:55', 'S 2026-09-14 23:59', 'E 2026-09-15 00:05', 'S 2026-09-15 07:14', 'E 2026-09-17 07:00', 'S 2026-09-17 16:00');
  // fetch falso: devolve um CSV com o cabeçalho da planilha real
  const csv = ['ID,Nome,Tipo,Data,Hora,Local'].concat(regs.map((r, i) =>
    [i, r.nome, r.tipo, r.dia.split('-').reverse().join('/'), r.hora, 'Sede'].join(','))).join(String.fromCharCode(10));
  w.fetch = () => Promise.resolve({ ok: true, text: () => Promise.resolve(csv) });
  w.document.getElementById('funcTexto').value = 'ana';
  w.document.getElementById('ini').value = '2026-09-13'; w.document.getElementById('fim').value = '2026-09-17';
  w.eval('consultar')().then(() => {
    const sit = [...w.document.querySelectorAll('#outCons tbody tr')].map(tr => tr.cells[0].textContent.substring(0, 2) + ':' + tr.cells[2].textContent);
    ok(sit.join(' ') === '13:domingo 14:trabalhado 15:continuação do dia anterior 16:FALTA 17:trabalhado TO:2 dia(s) · 1 falta(s)', sit.join(' '));
    console.log(falhas ? `\n${falhas} FALHA(S)` : '\nTudo passou.');
    process.exit(falhas ? 1 : 0);
  });
}
