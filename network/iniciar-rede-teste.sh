#!/usr/bin/env bash
# Atalho para testes completos da Fase 2 do TCC:
# Executa todo o ciclo de teste de ponta a ponta em um único comando:
#   1. Sobe a rede Hyperledger Fabric (subir-rede.sh)
#   2. Compila e instala o chaincode movimentacao (instalar-chaincode.sh)
#   3. Sobe a API REST e o configtxlator conectados à rede real (docker compose)
#   4. Aguarda a API responder com status ONLINE em modo FABRIC_REAL
#   5. Constrói e roda o simulador dos 100 eventos (a menos que passe --sem-simulador)
#
# Uso:
#   bash network/iniciar-rede-teste.sh
#   bash network/iniciar-rede-teste.sh --sem-simulador

set -e

PASTA_NETWORK="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$PASTA_NETWORK/funcoes.sh"
PASTA_REPO="$(cd "$PASTA_NETWORK/.." && pwd)"

RODAR_SIMULADOR=true

for arg in "$@"; do
  case "$arg" in
    --sem-simulador)
      RODAR_SIMULADOR=false
      ;;
    -h|--help|--ajuda)
      echo "Uso: bash network/iniciar-rede-teste.sh [opções]"
      echo ""
      echo "Opções:"
      echo "  --sem-simulador   Sobe a rede, instala o chaincode e ativa a API, mas não dispara o simulador"
      echo "  -h, --help        Exibe esta ajuda"
      exit 0
      ;;
    *)
      aviso "Opção desconhecida: $arg"
      ;;
  esac
done

echo "======================================================================"
echo "  Iniciando Ambiente Completo de Testes da Rede Fabric (TCC SNT)"
echo "======================================================================"

cd "$PASTA_REPO"

# 1. Subir a rede Fabric
info "Passo 1/4: Subindo a rede Hyperledger Fabric (CET-RJ, CET-SP e SNT)..."
bash "$PASTA_NETWORK/subir-rede.sh"

# 2. Instalar o chaincode
info "Passo 2/4: Instalando o chaincode 'movimentacao' com a política de endosso tripartite..."
bash "$PASTA_NETWORK/instalar-chaincode.sh"

# 3. Subir a API conectada à rede Fabric real e o configtxlator
info "Passo 3/4: Subindo a API REST e o configtxlator conectados à rede real..."
docker compose -f docker-compose.yml -f docker-compose.fabric.yml up -d --build api

# 4. Aguardar a API responder
info "Aguardando a API ficar online em modo FABRIC_REAL..."
API_PRONTA=false
for i in {1..30}; do
  RESPOSTA=$(curl -s http://localhost:3000/health 2>/dev/null || true)
  if echo "$RESPOSTA" | grep -q "FABRIC_REAL"; then
    API_PRONTA=true
    break
  fi
  sleep 1
done

if [ "$API_PRONTA" = true ]; then
  ok "API respondendo na porta 3000 em modo FABRIC_REAL!"
else
  falhar "A API não respondeu com status FABRIC_REAL em tempo hábil. Verifique os logs com: docker compose logs api"
fi

# 5. Executar o simulador (se habilitado)
if [ "$RODAR_SIMULADOR" = true ]; then
  echo ""
  info "Passo 4/4: Construindo imagem e emitindo os 100 eventos do simulador..."
  info "(Cada transação aguarda a validação do bloco pelo Fabric; tempo estimado: 3 a 4 minutos)"
  docker compose build simulador
  docker compose -f docker-compose.yml -f docker-compose.fabric.yml run --rm simulador
  ok "Simulação concluída com sucesso! Todos os eventos foram gravados na rede real."
else
  info "Passo 4/4: Simulação ignorada conforme parâmetro --sem-simulador."
fi

echo ""
echo "======================================================================"
echo -e "\033[0;32m  Ambiente de testes pronto e operacional!\033[0m"
echo "======================================================================"
echo "Acessos:"
echo "  - Portal Web:       http://localhost:3000/"
echo "  - Swagger UI:       http://localhost:3000/api-docs"
echo "  - Health Check:     http://localhost:3000/health"
echo ""
echo "Para desligar tudo quando terminar os testes:"
echo "  bash network/parar-rede-teste.sh"
echo "======================================================================"
