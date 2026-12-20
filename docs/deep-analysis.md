# Análise profunda

A Visão geral continua sendo a leitura rápida de 30 segundos. A análise profunda
fica em `/dashboard/analise-profunda` e responde por que o sinal aconteceu.

## Recortes

- Período: Hoje, Esta semana, 7/30/90 dias ou intervalo personalizado.
- Pesquisa, nota/faixa, causa, intenção de retorno e busca em comentários.
- Filtros combináveis e refletidos na URL, para compartilhar e voltar sem perder contexto.
  Cada mudança relevante cria uma entrada de histórico (a busca entra após uma
  pausa na digitação); voltar/avançar restaura o recorte, e o retorno à Visão
  geral preserva o período, inclusive o personalizado. A URL é a fonte de
  verdade também na remontagem da tela (`pageshow`), para voltar da Visão
  geral não restaurar período/filtros antigos. Pesquisa/causa inexistentes
  na URL são normalizadas para “Todas” sem contar como filtro ativo. Um
  intervalo personalizado inválido não vira 30 dias em silêncio: a tela
  avisa o que ajustar em De/Até e não carrega/exporta até ficar válido.
  Durante uma atualização, o recorte anterior permanece visível e
  identificado como anterior, sem piscar para zero.
- Comentários ordenáveis por recentes ou piores notas, sem expor dados de contato.
- Exportação CSV somente do recorte filtrado.

## Leituras

- Saúde, média, saldo, positivas/negativas, retorno e causa dominante do recorte.
- Distribuição completa 1–5 e evolução diária/semanal conforme o período.
- Causa × distribuição de notas × intenção de retorno.
- Retorno por faixa de nota: 4–5, 3 e 1–2.
- Insight determinístico com evidência, amostra e próxima ação.

## Comparação

O período anterior tem a mesma duração e recebe exatamente os mesmos filtros.
A comparação só é tratada como conclusiva quando os dois períodos têm pelo
menos 10 respostas válidas no recorte. Abaixo disso, a interface mostra os
números e a amostra, mas não julga melhora ou piora.

## Limites atuais

- Causa, retorno e comentário ainda são reconhecidos por título/topic da pergunta;
  papéis explícitos de pergunta ficam para uma fatia com desenho/schema.
- Canal e unidade não são filtráveis porque ainda não existem como dado confiável.
- A agregação continua em memória sobre a fonte autenticada da empresa; alto
  volume deve migrar para agregação SQL/RPC/cache.
