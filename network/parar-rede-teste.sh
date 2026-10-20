#!/usr/bin/env bash
# Atalho para encerrar todos os serviços do ambiente de teste da Fase 2:
#   1. Derruba a API e o configtxlator do Docker Compose
#   2. Derruba os nós e contêineres da rede Hyperledger Fabric (derrubar-rede.sh)
#
# Uso:
#   bash network/parar-rede-teste.sh

set -e

PASTA_NETWORK="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$PASTA_NETWORK/funcoes.sh"
PASTA_REPO="$(cd "$PASTA_NETWORK/.." && pwd)"

echo "== Parando o ambiente de teste e a rede Fabric =="

cd "$PASTA_REPO"

info "Derrubando contêineres da API REST e do configtxlator..."
docker compose -f docker-compose.yml -f docker-compose.fabric.yml down --remove-orphans 2>/dev/null || true
ok "Serviços do docker-compose finalizados."

info "Derrubando a rede Hyperledger Fabric..."
bash "$PASTA_NETWORK/derrubar-rede.sh"

echo ""
ok "Ambiente de teste e rede Fabric totalmente desligados."
