#!/usr/bin/env bash
# Prepara o terminal para usar o comando peer como uma identidade do projeto.
# Mostra os "export" necessários; o eval aplica no terminal atual.
# Uso: eval "$(rede/projeto/identidade.sh <projeto> <org> [Admin|User1])"
#   ex.: eval "$(rede/projeto/identidade.sh lista-espera cetrj User1)"
source "$(dirname "$0")/../funcoes.sh"
carregar_cefet
carregar_projeto "${1:-}" > /dev/null
org=${2:-}
quem=${3:-Admin}
achou=nao
for linha in "${ORGANIZACOES[@]}"; do
  ler_org "$linha"
  if [ "$ORG" = "$org" ]; then
    achou=sim
    break
  fi
done
[ "$achou" = "sim" ] || falhar "a organização '$org' não está no projeto $PROJETO"
usar_identidade "$ORG" "$MSP" "$PEER_PORTA" "$quem"
cat <<FIM
export PATH="$FABRIC_DIR/bin:\$PATH"
export FABRIC_CFG_PATH="$FABRIC_CFG_PATH"
export CORE_PEER_TLS_ENABLED=true
export CORE_PEER_LOCALMSPID=$CORE_PEER_LOCALMSPID
export CORE_PEER_ADDRESS=$CORE_PEER_ADDRESS
export CORE_PEER_MSPCONFIGPATH="$CORE_PEER_MSPCONFIGPATH"
export CORE_PEER_TLS_ROOTCERT_FILE="$CORE_PEER_TLS_ROOTCERT_FILE"
export ORDERER_CA="$ORDERER_CA"
export P="$P"
export CANAL=$CANAL
echo "agora como $quem@$ORG ($MSP), falando com $CORE_PEER_ADDRESS"
FIM
