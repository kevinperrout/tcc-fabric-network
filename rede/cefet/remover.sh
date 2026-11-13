#!/usr/bin/env bash
# Derruba a rede do CEFET (CA e orderer) e APAGA os certificados e os blocos dela.
# Só funciona se o orderer não atender mais nenhum canal: remova os projetos antes.
# Uso: rede/cefet/remover.sh
source "$(dirname "$0")/../funcoes.sh"
carregar_cefet

echo "== Rede do CEFET: remover"
COMPOSE="$PASTA_CEFET/compose/rede-cefet.yaml"

passo 1/3 "canais que o orderer ainda atende"
if curl -s "http://localhost:$ORDERER_PORTA_OPS/healthz" > /dev/null 2>&1; then
  canais=$(osnadmin_cefet channel list 2>/dev/null | sed -n '/^{/,$p' | jq -r '[.channels[]?.name] | join(" ")')
  [ -z "$canais" ] || falhar "o orderer ainda atende os canais: $canais. Remova antes cada projeto: rede/projeto/remover.sh <projeto>"
  ok "nenhum canal"
else
  ok "o orderer não está no ar"
fi

passo 2/3 "confirmação"
echo "   Isto apaga a CA do CEFET, os certificados do orderer e do administrador e os blocos do orderer."
read -r -p "   Digite APAGAR para confirmar: " resposta
[ "$resposta" = "APAGAR" ] || falhar "cancelado"

passo 3/3 "derrubar e apagar"
if [ -f "$COMPOSE" ]; then
  rodar docker compose -f "$COMPOSE" down -v
fi
apagar_pasta "$PASTA_CEFET"

echo
echo "Rede do CEFET removida. Para subir de novo: rede/cefet/2-subir-ca.sh e 3-subir-orderer.sh"
