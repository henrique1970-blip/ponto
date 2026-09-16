# Ponto · Cálculos — página HTML autônoma

`index.html` lê o **CSV publicado** da aba `Registros` da planilha escolhida,
calcula no navegador com a mesma regra do `move_calcula.gs` e mostra a tabela
do mês com download em XLSX. Depois, consulta por funcionário num período
(horas + faltas).

Não usa Apps Script. Não grava nada na planilha.

## Como abrir

- **PC:** clique duplo em **`abrir.bat`** (não no `index.html`). Ele sobe um
  servidor local nesta pasta e abre `http://localhost:8123/index.html`. Feche
  a janelinha preta minimizada para encerrar. Precisa de Python no PATH.
- **Celular:** hospedar a pasta (ex.: GitHub Pages) e "Adicionar à tela inicial".

Por que não clique duplo: página aberta do disco (`file://`) manda origem
"null" ao Google, e o Google recusa a leitura — dá "Request timed out" ou erro
de CORS, logado ou anônimo. De `localhost` ou de um site, autoriza.

## Planilhas

Cada planilha de origem está **publicada na web** (Arquivo → Compartilhar →
Publicar na web → aba `Registros` → CSV). O link gerado está em `PONTOS.csv`
no início do `<script>`. Se despublicar ou republicar, o link muda: atualize lá.

| Rádio | Planilha |
|---|---|
| Celular pessoal | `ponto_entrada_saida_celular_func` |
| Oficina | `Ponto_oficina` |

O Google republica o CSV em até **5 minutos** depois de cada alteração —
marcação de agora há pouco pode ainda não aparecer.

Meses movidos à mão para `MMAAAA_registros`: para a consulta enxergá-los,
publique a aba também e ponha o link em `PONTOS.<ponto>.arquivos['MMAAAA']`.

## O que faz

1. **Cálculo do mês** — mês → tabela `Nome, Data, Entrada_1…Saida_3, Total,
   Extras 50%, Extras 100%, Noturno, Obs`, uma linha por pessoa/dia de
   trabalho. Linha laranja = tem aviso em `Obs`. **Baixar XLSX** (aba
   `MMAAAA_calculos`) e **Abrir em nova janela** (para imprimir).
2. **Consulta por funcionário** — nome (lista do mês carregado, ou digitado) +
   período. Dia a dia: trabalhado / FALTA / domingo / feriado / continuação do
   dia anterior / antes do 1º registro. Falta = seg–sáb sem marcação, não
   feriado, depois do primeiro registro da pessoa. Totais no fim. XLSX e nova
   janela também.

## Regras de cálculo

Do `move_calcula.gs`: domingo tudo a 100%; nos outros dias, o que passar de
`JORNADA_H` (8 h) é 50%; noturno 21h–05h (`NOTURNO`; a CLT usa 22h–05h).
Feriado (`FERIADOS`) vale como domingo: 100%.

**Pareamento — diferente do script original.** O script pareava as batidas
pela ordem dentro do dia civil (1ª–2ª, 3ª–4ª…). Isso errava em três casos
que apareceram na planilha real em 16/09/2026:

| Caso | Marcações | Ordem no dia (script) | Por Tipo (página) |
|---|---|---|---|
| Turno da noite | dia 04: `S03:55 E17:36 S23:31 E23:59` | `03:55–17:36` = 13h41 fictícias | `03:55` fecha a entrada `23:05` do dia 03; `23:59` fecha às `08:29` do dia 05 |
| Corte de meia-noite | `E17:55 S23:59` + `E00:05 S07:14` | duas metades < 8 h, extra zero | uma jornada de 13h13, 5h13 a 50% |
| Entrada dupla | `E06:59 E07:36 S11:17` | `06:59–07:36` | `07:36–11:17`; a 06:59 vira aviso |

A página pareia **Entrada → Saída pela coluna `Tipo`, em ordem cronológica,
atravessando o dia**. A jornada pertence ao **dia da entrada**; se começa até
`PAUSA_H` (4 h) depois da saída anterior, continua o mesmo dia de trabalho
(almoço, corte de meia-noite). Na tabela, `03:55+` = saída no dia seguinte;
`+00:05` = jornada que começou no dia seguinte ao da linha.

Também: par mais longo que `JORNADA_MAX_H` (16 h, o mesmo limite do app) é
entrada esquecida — vira dois avisos, não uma jornada de 17 h; dia de trabalho
com mais de 16 h somadas ganha "conferir" em `Obs`; toque duplo (batida a
menos de 2 min da anterior, de qualquer tipo) é descartado; marcação que não fecha par vira aviso em `Obs` e não conta;
grafias diferentes do mesmo nome ("ferreira"/"Ferreira") são a mesma pessoa.
Planilha sem coluna `Tipo` cai na regra antiga (ordem no dia).

Teste: `cd tests && node calculos.test.js` (também roda no `npm test`).

Feriados em `FERIADOS` (2026, Unaí); dias de trabalho em `DIAS_TRABALHO`.
