# Testes do Ponto Digital

Rodam no PC, sem celular e sem internet. Nada aqui é carregado pelo app —
o `index.html` não conhece esta pasta.

```bash
cd tests
npm install
npm test
```

## `smoke.js`

Carrega o **`index.html` de verdade** num navegador simulado (jsdom) e troca só
o que não roda no Node: o face-api do CDN, a câmera, a geolocalização, o
`navigator.onLine` e o `fetch`. Depois dirige o app — finge um rosto
reconhecido, aperta o botão, lê o IndexedDB.

Cobre a política de localização inteira:

| Cenário | Esperado |
|---|---|
| Com rede, sem localização | bloqueia; nada é gravado |
| Localização funcionando | grava com lat/lon/precisão |
| Toque duplo | o segundo é ignorado (carência) |
| Sem rede, sem localização | grava com `lat`/`lon` nulos e `semLocal: true` |
| Permissão negada, mesmo sem rede | bloqueia |
| `navigator.onLine` mentindo | a sondagem de rede desempata |
| Saída logo depois da entrada | travada pelo intervalo curto; 30 min depois libera |
| Configurações da jornada | validação de faixa, campo em branco volta ao padrão, grava em `cfg` |
| Cadastro com plantão | campo gravado, etiqueta na lista |

O último grupo confere que **nenhum erro apareceu no console**. É a rede de
segurança mais importante: em 07/2026 um `SyntaxError` de um parêntese faltando
no `esc()` deixou o app inteiro morto, sem nada visível na tela. Este teste pega
isso em segundos.

## `ponto2-smoke.js`

O mesmo tratamento do `smoke.js`, mas para o **`ponto2/index.html`**: carrega o
app inteiro em jsdom (com face-api, câmera, GPS e canvas trocados por dublês) e
dirige o registro até o fim — abre a confirmação, aperta o botão, lê o
IndexedDB.

| Cenário | Esperado |
|---|---|
| Ninguém marcado como entrada+saída | o título continua "Registro de Saída" |
| Alguém marcado | título vira "Registro de Ponto" |
| 1ª marcação de quem está marcado | tela e botão dizem ENTRADA; grava `type:'entry'` |
| Logo depois da entrada | saída travada pelo intervalo curto |
| Meia hora depois | grava `type:'exit'` |
| Funcionário sem a marca | só saída, com a trava de 12h |

## `regra.test.js` — a regra de entrada/saída, nos dois apps

Recorta do **`index.html` de verdade** a seção `planoDoRegistro` — a regra que
decide se a próxima marcação da pessoa é entrada ou saída, e se já está
liberada — e a roda numa VM do Node contra um histórico de ponto falso, com
relógio simulado. Não precisa de jsdom nem de câmera.

A regra é a **mesma** na raiz e no ponto2, então o arquivo roda duas vezes:

```bash
node regra.test.js          # ponto2/index.html
node regra.test.js raiz     # index.html (a raiz)
```

| Cenário | Esperado |
|---|---|
| Sem histórico | Entrada |
| Entrada há 1min | Saída, travada (intervalo curto) |
| Saída há 1h, mesmo dia | Entrada liberada — volta de intervalo |
| Saída há 6h, mesmo dia | Entrada travada (12h) — jornada nova |
| Entrada de ontem 23:00 | Saída — o turno noturno fecha |
| Entrada além da janela | Entrada; a saída esquecida não prende ninguém |
| Saída 23:50, volta 00:05 | Entrada liberada — corte de meia-noite |
| Plantão, 6 marcações na noite | todas passam, alternadas |
| `minHours`/`minEntre`/`pausaMax` = 0 | cada trava desliga sozinha |

Se um dia as duas regras divergirem de propósito, é aqui que aparece.

## `apps-script.test.js` — a planilha da raiz

Executa o **`apps-script.gs` de verdade** numa VM do Node, contra um
`SpreadsheetApp` falso que imita o comportamento real do `insertColumnBefore` e
do `deleteRows`.

O que importa: nenhuma migração pode perder as **chaves de deduplicação já
gravadas**. Se perdesse, tudo que estivesse pendente nos celulares voltaria
duplicado na planilha.

| Cenário | Esperado |
|---|---|
| Planilha de 9 colunas em uso | a `Precisão (m)` entra antes da `Chave`, arrastando a coluna inteira com os dados |
| Planilha vinda da versão com painel | as 3 linhas do painel e a coluna `Anulado` saem, o cabeçalho volta para a linha 1 e os registros ficam |
| Reenvio do mesmo ponto | ignorado pela chave |
| As duas cópias do Apps Script | o arquivo `.gs` e o literal embutido no `index.html` não podem divergir |

## `ponto2-planilha.test.js` — a planilha do ponto2

Mesma técnica, com um mock de **várias abas**, para as migrações de aba:

| Cenário | Esperado |
|---|---|
| Só existe a `Saidas` antiga | vira `Registros`, com o histórico |
| Existem `Registros` e `Saidas` | o que falta é absorvido pela chave; a antiga é **aposentada, não apagada** |
| Planilha vinda da versão com painel | 3 linhas e a coluna `Anulado` saem; rodar de novo não apaga mais nada |

## Se um teste quebrar depois de mexer no app

Os testes acessam variáveis internas do `index.html` por um gancho
(`window.__t`) injetado antes do `</body>`. Renomear uma variável exposta ali
quebra o teste sem que o app tenha problema nenhum — nesse caso, ajuste o
gancho no topo do `smoke.js`.
