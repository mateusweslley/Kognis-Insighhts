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
