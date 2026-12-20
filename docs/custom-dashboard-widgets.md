# Widgets personalizados com paridade da Visão geral

A Visão geral é a referência visual da Kognis. Dashboard criado pelo usuário
não pode parecer outro produto: nenhum card grande com um número solto e
metadado repetido.

## Sistema único

- `src/lib/dashboard-widget-presentation.ts` é a fonte única de tamanhos,
  recomendação por modelo de análise, aviso de tamanho apertado/vazio, grade
  e cor semântica. Canvas, builder e templates consomem o mesmo módulo.
- Tamanhos usam as colunas existentes `width`/`height` de
  `dashboard_widgets` (sem schema novo): Compacto 1×1, Padrão 1×2,
  Amplo 2×1, Alto 1×3 e Destaque 2×2.
- O builder recomenda o tamanho da análise escolhida e avisa quando o
  tamanho manual pode ficar apertado/ilegível ou vazio. No modo edição, o
  card também mostra o aviso.

## KPI rico, não número solto

O resolvedor (`dashboard-metric-resolver.ts`) entrega contexto junto do
número, e o renderizador (`widget-renderer.tsx`) mostra sempre:

- selo com ícone + nome semântico da análise (nunca o título repetido) e
  período (“Todo o período” — widgets ainda não têm filtro de período);
- número com unidade/escala (`/5`, `/10`, “respostas recebidas”);
- detalhe auditável (numerador/denominador, média, mediana, intervalo);
- faixas quando fazem sentido: NPS com promotores/neutros/detratores e
  média 0–10; média/saldo com positivas/neutras/negativas; percentuais com
  barra de participação;
- contagens com mini-evolução de 14 dias até a resposta mais recente e
  comparação dos últimos 7 dias da série com os 7 anteriores;
- interpretação curta e determinística, sem IA inventando;
- `n=` e confiança sempre, com aviso de amostra insuficiente/baixa.

Distribuição vira barras ranqueadas com contagem/percentual visíveis (sem
depender de tooltip), evolução e temas trazem leitura de pico/liderança, e
comentários mostram data e volume.

## Visualizações além do KPI

Volume aceita barras/linha, NPS e faixas aceitam barras, média aceita
distribuição (barras) e evolução (linha), saldo/percentuais aceitam barras
de faixas e participação da líder aceita o ranking. O catálogo continua
recomendadas primeiro, avançadas depois.

## Builder e modo edição

- A prévia do builder carrega os dados reais da pesquisa selecionada e usa
  o mesmo card/renderizador do dashboard: o que você vê é o que será salvo,
  incluindo tamanho.
- Título vazio cai no nome da análise, nunca em “Análise”.
- Leitura é o padrão: mover/editar/excluir só aparecem em “Editar
  dashboard”, fora do caminho dos dados.
- Templates nascem com título útil e tamanho recomendado, sem amarrar
  pesquisa/pergunta de antemão e sem fingir NPS sem pergunta 0–10.

## Limitações

- Widgets ainda leem todo o período da pesquisa; filtro de período por
  dashboard/widget é fatia separada.
- Agregação continua no cliente sobre as respostas carregadas; alto volume
  pede SQL/RPC/cache.
- Causa/retorno/comentário seguem reconhecidos por título/topic até os
  papéis explícitos de pergunta existirem.

## Correções do teste do preview

- Evolução de volume usa a mesma série diária local da mini-evolução do KPI,
  com zeros nos dias sem resposta e pico diário explícito (semanal acima de
  92 dias); a linha não usa suavização que pareça acumulado.
- Títulos legados genéricos (“Análise”, “metricas”, “Opção”, “comentarios”…)
  são exibidos pelo nome semântico da análise sem apagar o título salvo;
  o builder sugere esse nome ao salvar. Dashboards homônimos ganham a data
  de criação no seletor.
- Comentários indicam “Mostrando X de Y” e têm “Ver mais”.
- A Visão geral não refaz a busca ao receber o snapshot, então
  “Atualizando indicadores…” não persiste após carregar.
