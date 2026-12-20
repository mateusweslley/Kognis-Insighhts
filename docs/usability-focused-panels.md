# Usabilidade — painéis focados

## Problema

Editar pesquisa, abrir perguntas/QR, criar dashboard e adicionar widget abriam seções empilhadas longe do clique. A página ficava gigante, o usuário precisava rolar para encontrar o formulário e não tinha confirmação clara de que a ação tinha funcionado.

## Modelo adotado

- **Uma tarefa por vez:** ações abrem um painel focado, em tela cheia no mobile e lateral no desktop.
- **Contexto preservado:** fechar/salvar restaura foco e posição de rolagem da lista/dashboard.
- **Feedback visível:** loading nos botões, erro dentro do painel, toast de sucesso e item alterado destacado temporariamente.
- **Acessibilidade:** diálogo modal rotulado, foco inicial no primeiro campo, armadilha de Tab, Esc e botão de fechar.
- **Pesquisa como workspace:** abas Perguntas, Compartilhar/QR e Configurações dentro do mesmo painel.
- **Dashboard orientado a dados:** criar dashboard e adicionar/editar widget acontecem em painel focado; widget mostra prévia da análise escolhida antes de salvar.

## Escopo desta fatia

- Nova pesquisa e workspace da pesquisa.
- Perguntas, incluindo nova/editar pergunta em painel aninhado.
- Compartilhar/QR e configurações da pesquisa.
- Novo dashboard, adicionar/editar widget.
- Formatação de média com no máximo duas casas e percentuais de distribuição de notas no tooltip/tabela.

Sem schema novo e sem alterar dados, widgets ou pesquisas existentes.

## Correções do teste de preview

- **Pilha de painéis:** somente o painel do topo responde a Esc, Tab e clique no fundo. Fechar “Editar pergunta” volta ao workspace na aba Perguntas, com foco e rolagem preservados, sem fechar o workspace.
- **Novo dashboard confiável:** o painel de criação fica montado independentemente do carregamento da lista; falha ao carregar mostra alerta com “Tentar novamente” e não deixa o botão sem resposta.
- **Mobile sem overflow:** listas de Pesquisas e Respostas usam colunas `minmax(0,1fr)` e cards contidos, sem corte do botão Gerenciar.
- **Eixo X legível:** gráficos pulam rótulos que não cabem, usam fonte menor/inclinação leve e truncam o rótulo; texto completo permanece na tabela e no tooltip.

## Próximas fatias possíveis

- Aplicar o mesmo padrão a campanhas, respostas e configurações da empresa.
- Confirmações destrutivas em painel focado em vez de `window.confirm`/confirmação inline.
- Deep links para workspace/aba quando houver necessidade de compartilhar estado.
