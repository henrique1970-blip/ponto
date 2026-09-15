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
   Extras 50%, Extras 100%, Noturno, Obs`, uma linha por pessoa/dia. Regra do
   script: pares na ordem do dia, domingo 100%, acima de 8 h 50%, noturno
   21h–05h. Linha laranja = marcação sem par. **Baixar XLSX** (aba
   `MMAAAA_calculos`) e **Abrir em nova janela** (para imprimir).
2. **Consulta por funcionário** — nome (lista do mês carregado, ou digitado) +
   período. Dia a dia: trabalhado / FALTA / domingo / feriado / antes do 1º
   registro. Falta = seg–sáb sem marcação, não feriado, depois do primeiro
   registro da pessoa. Totais no fim. XLSX e nova janela também.

Dois ajustes além do script original, ambos vindos dos dados reais:

- **Grafias diferentes do mesmo nome** ("ferreira"/"Ferreira", espaço duplo)
  são a mesma pessoa; aparece a primeira grafia.
- **Toque duplo** (batida a menos de 2 min da anterior) é descartado e
  anotado em `Obs`. Sem isso, `12:12, 12:12, 18:02, 18:02` casava
  `12:12–12:12` e `18:02–18:02` e perdia a tarde inteira.

Feriados em `FERIADOS` (2026, Unaí); dias de trabalho em `DIAS_TRABALHO`.
