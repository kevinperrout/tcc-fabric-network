#!/usr/bin/env bash
# Camada 2: a "rede vazia do CEFET".
# Liga o orderer do CEFET, sem nenhum canal. Os projetos ativam os seus canais depois.
# Uso: rede/cefet/3-subir-orderer.sh
source "$(dirname "$0")/../funcoes.sh"
carregar_cefet

echo "== Rede do CEFET: orderer"
COMPOSE="$PASTA_CEFET/compose/rede-cefet.yaml"

passo 1/3 "conferir os certificados do orderer"
[ -f "$CEFET_ORG/orderers/orderer.cefet/tls/server.crt" ] && [ -f "$COMPOSE" ] \
  || falhar "faltam os certificados do orderer. Rode antes: rede/cefet/2-subir-ca.sh"
ok "certificados em $CEFET_ORG/orderers/orderer.cefet"

passo 2/3 "ligar o orderer"
rodar docker compose -f "$COMPOSE" up -d orderer.cefet
esperar_saude orderer.cefet "$ORDERER_PORTA_OPS"

passo 3/3 "canais atendidos pelo orderer"
osnadmin_cefet channel list

echo
echo "Rede do CEFET no ar. Cada projeto entra com os scripts de rede/projeto/ (veja rede/README.md)."
