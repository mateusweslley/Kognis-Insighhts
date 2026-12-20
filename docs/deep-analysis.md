# Análise profunda

A Visão geral continua sendo a leitura rápida de 30 segundos. A análise profunda
fica em `/dashboard/analise-profunda` e responde por que o sinal aconteceu.

## Recortes

- Período: Hoje, Esta semana, 7/30/90 dias ou intervalo personalizado.
- Pesquisa, nota/faixa, causa, intenção de retorno e busca em comentários.
- Filtros combináveis e refletidos na URL, para compartilhar e voltar sem perder contexto.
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
