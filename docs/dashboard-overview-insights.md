# Nova Visão geral — regras implementadas

A Visão geral usa apenas dados da empresa autenticada e a pergunta principal
`rating` 1–5 de cada pesquisa. Respostas sem essa nota não entram nas métricas
de saúde, saldo, causa, retorno ou alertas.

## Regras

- Saldo de percepção: `% de notas 4–5 − % de notas 1–2`.
- Confiança: `<10` insuficiente, `10–29` baixa, `30–99` moderada,
  `100+` alta.
- Saúde: com confiança insuficiente, `Aguardando dados`; caso contrário,
  saldo `>=60` Excelente, `40–59` Boa, `10–39` Regular e `<10`
  Atenção necessária.
- Causa: pergunta de escolha única cujo título/topic indica o que pesou,
  motivo, causa ou influência.
- Retorno: pergunta de escolha única sobre voltar/retornar, normalizada para
  Sim, Talvez e Não.
- Insight principal: regra determinística com evidência e amostra; sem
  amostra suficiente, a interface não conclui.
- Cupons: campanhas filtradas por `company_id`; claims lidos somente pelos
  IDs dessas campanhas. Emitidos/resgatados respeitam o período; teto soma
  apenas campanhas ativas com teto definido.

## Limitações desta fatia

- Sem schema novo: versionamento de perguntas, status válida/parcial/
  abandonada e agregação SQL continuam pendentes.
- Causa e retorno dependem de perguntas reconhecíveis pelo título/topic;
  uma configuração explícita de papéis de pergunta é o próximo passo.
- A fonte ainda carrega a janela de respostas no servidor e calcula em
  memória; alto volume pede agregação SQL/RPC ou cache.
- Dashboards salvos/builder foram preservados como análise secundária.

## Período, fuso e semântica de respostas

- Presets: hoje, esta semana (segunda a domingo), últimos 7/30/90 dias e
  intervalo personalizado inclusivo. Todos usam dias de calendário em
  `America/Fortaleza`; comparação é o intervalo imediatamente anterior com a
  mesma duração.
- Evolução agrupa pelo dia local da resposta, incluindo o dia atual.
- **Recebidas na empresa** é o total de respostas com alguma resposta válida
  em todas as pesquisas da empresa no período. Não é a amostra da saúde: a
  amostra válida da pergunta principal aparece separada no hero.

## Mapa de análises por tipo de pergunta

| Tipo | Recomendadas | Avançadas |
|---|---|---|
| Nota 1–5 | média, saldo, % positivo, distribuição, evolução da média | respondidas, taxa, mediana, % negativo, volume |
| Nota 0–10 | NPS, média, distribuição, evolução da média | respondidas, taxa, mediana, promotores/neutros/detratores, volume |
| Número | média, mediana, distribuição, evolução da média | respondidas, taxa, soma, mínimo, máximo, volume |
| Escolha única | distribuição, ranking, participação do líder | respondidas, taxa, volume |
| Texto curto/longo | comentários recentes, volume | termos frequentes, respondidas, taxa, volume no tempo |
| Nome/e-mail/telefone | cobertura do dado | respondidas, taxa, volume; valores nunca são expostos no widget |

Próxima fatia sem schema novo: filtros globais nos dashboards salvos e
comparação por widget. Exige desenho/schema: papéis explícitos de pergunta,
versionamento, status válida/parcial/abandonada, unidade/formato de número e
agregação SQL para alto volume.
