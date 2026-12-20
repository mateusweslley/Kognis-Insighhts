# Limite personalizável de cupons

Campanhas com recompensa usam `campaigns.max_claims_total` como limite total de
cupons emitidos (claims não anulados), somando todos os clientes.

## Configuração

- Presets no criar/editar: 50, 100, 200, 500 e 1.000 cupons.
- Valor personalizado inteiro maior que zero.
- Padrão seguro: 200 quando uma campanha com recompensa é salva sem limite.
- Campanhas legadas sem limite continuam visíveis como “sem limite definido” e
  recebem orientação para definir um teto; ao editar/salvar com recompensa, o
  padrão seguro é aplicado se o campo ficar em branco.
- O limite pode ser aumentado a qualquer momento.
- Reduzir abaixo da quantidade já emitida é bloqueado. Para encerrar novas
  emissões, pause/arquive a campanha. Cupons já emitidos não são invalidados.

## Acompanhamento do dono

Lista, edição e detalhes mostram emitidos, restantes, percentual usado e barra
de progresso. Em 80% ou mais aparece aviso visual de limite quase atingido; em
100%, estado de limite atingido com orientação para aumentar o limite.

Não há notificação ativa (e-mail/WhatsApp/push) nesta fatia porque isso exigiria
infraestrutura e consentimento de canal novos. Os avisos de 80%/100% são visuais
na área de campanhas.

## Ao atingir o limite

A resposta continua salva e nenhum novo cupom é emitido. Com a migration
`supabase/017_coupon_limit_completion.sql` aplicada em uma etapa separada, a RPC
retorna `reward_status = out_of_stock` e a mensagem:

> Obrigado! Sua resposta foi registrada. Os cupons desta campanha já acabaram,
> mas sua opinião chegou para a equipe.

Sem a 017, o comportamento seguro atual permanece: resposta salva, sem cupom e
agradecimento genérico. A 017 não é aplicada por merge/deploy do app.

## Concorrência

A garantia continua no banco: a RPC interna seleciona a campanha com
`FOR UPDATE`, conta claims não anulados e só emite se a contagem estiver abaixo
de `max_claims_total`, tudo na mesma transação. Submissões simultâneas pelo
último cupom salvam as respostas e emitem no máximo um claim para aquela vaga.
