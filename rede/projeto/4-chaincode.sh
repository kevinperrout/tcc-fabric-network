#!/usr/bin/env bash
# Camada 3, parte 4: o chaincode do projeto.
# Compila (se for TypeScript), empacota, instala nos peers, aprova em cada
# organização e confirma a definição no canal.
# Pode ser rodado de novo depois de mudar o código, a política de endosso ou as
# organizações do canal: ele percebe a mudança e atualiza a definição do chaincode
# (próxima "sequência"), com a aprovação de todas as organizações. Se nada mudou, não faz nada.
# Uso: rede/projeto/4-chaincode.sh <projeto>      (ex.: lista-espera)
source "$(dirname "$0")/../funcoes.sh"
carregar_cefet

echo "== Projeto: chaincode"
carregar_projeto "${1:-}"
case $CHAINCODE_PASTA in
  /*) CC_DIR=$CHAINCODE_PASTA ;;
  *) CC_DIR="$REPO_DIR/$CHAINCODE_PASTA" ;;
esac
[ -f "$CC_DIR/package.json" ] || falhar "chaincode não encontrado em $CC_DIR"
PACOTE="$P/chaincode/$CHAINCODE.tar.gz"
# Guarda a política de endosso da última definição confirmada, para perceber quando ela muda no .conf
POLITICA_ARQ="$P/chaincode/$CHAINCODE.politica"
POLITICA=()
[ -z "$POLITICA_ENDOSSO" ] || POLITICA=(--signature-policy "$POLITICA_ENDOSSO")

# Primeira organização: usada para as consultas ao canal
ler_org "${ORGANIZACOES[0]}"
PRIMEIRA=("$ORG" "$MSP" "$PEER_PORTA")

passo 1/6 "compilar o chaincode ($CHAINCODE_LINGUAGEM)"
if [ "$CHAINCODE_LINGUAGEM" = "typescript" ]; then
  rodar docker run --rm -u "$(id -u):$(id -g)" -e HOME=/tmp -e NPM_CONFIG_UPDATE_NOTIFIER=false -v "$CC_DIR":/cc -w /cc "$NODE_IMAGEM" \
    sh -c 'npm ci --no-audit --no-fund --loglevel=error && (npm test > /tmp/testes.txt 2>&1 || (cat /tmp/testes.txt; exit 1)) && grep -E "^# (tests|pass|fail) " /tmp/testes.txt && npm run build --silent'
  ok "testes passaram e o JavaScript está em $CC_DIR/dist"
else
  ok "JavaScript: não precisa compilar"
fi

passo 2/6 "empacotar"
mkdir -p "$P/chaincode"
rodar peer lifecycle chaincode package "$PACOTE" --path "$CC_DIR" --lang node --label "$CHAINCODE"
PACKAGE_ID=$(peer lifecycle chaincode calculatepackageid "$PACOTE")
VERSAO=${PACKAGE_ID#*:}
VERSAO=${VERSAO:0:12}
ok "pacote $PACOTE"
ok "package ID $PACKAGE_ID (versão $VERSAO = começo do hash do pacote)"

passo 3/6 "instalar o pacote no peer de cada organização"
for linha in "${ORGANIZACOES[@]}"; do
  ler_org "$linha"
  usar_identidade "$ORG" "$MSP" "$PEER_PORTA"
  if peer lifecycle chaincode queryinstalled 2>/dev/null | contem "$PACKAGE_ID"; then
    ok "peer0.$ORG já tem este pacote"
  else
    rodar peer lifecycle chaincode install "$PACOTE" 2>&1 | grep -E "Chaincode code package identifier|Error" || true
    peer lifecycle chaincode queryinstalled 2>/dev/null | contem "$PACKAGE_ID" || falhar "a instalação no peer0.$ORG falhou"
    ok "instalado no peer0.$ORG"
  fi
done
limpar_sobras_montagem

passo 4/6 "aprovar a definição em cada organização"
usar_identidade "${PRIMEIRA[@]}"
ATUAL=$(peer lifecycle chaincode querycommitted --channelID "$CANAL" --name "$CHAINCODE" --output json 2>/dev/null | jq -r '.sequence // empty' || true)
JA_VALE=nao
if [ -n "$ATUAL" ]; then
  JA_VALE=sim
  for linha in "${ORGANIZACOES[@]}"; do
    ler_org "$linha"
    usar_identidade "$ORG" "$MSP" "$PEER_PORTA"
    peer lifecycle chaincode queryapproved --channelID "$CANAL" --name "$CHAINCODE" --output json 2>/dev/null \
      | contem "$PACKAGE_ID" || JA_VALE=nao
  done
fi
if [ "$JA_VALE" = "sim" ] && [ -f "$POLITICA_ARQ" ] && [ "$(cat "$POLITICA_ARQ")" != "$POLITICA_ENDOSSO" ]; then
  JA_VALE=nao
  ok "a política de endosso mudou no .conf: a definição será aprovada de novo"
fi
if [ "$JA_VALE" = "sim" ]; then
  SEQUENCIA=$ATUAL
  ok "o canal já usa este pacote (sequência $SEQUENCIA); nada a aprovar"
else
  SEQUENCIA=$(( ${ATUAL:-0} + 1 ))
  for linha in "${ORGANIZACOES[@]}"; do
    ler_org "$linha"
    usar_identidade "$ORG" "$MSP" "$PEER_PORTA"
    rodar peer lifecycle chaincode approveformyorg -o "orderer.cefet:$ORDERER_PORTA" --tls --cafile "$ORDERER_CA" \
      --channelID "$CANAL" --name "$CHAINCODE" --version "$VERSAO" --sequence "$SEQUENCIA" \
      --package-id "$PACKAGE_ID" ${POLITICA[@]+"${POLITICA[@]}"} 2>&1 | grep -E "committed with status|Error" || true
    ok "$MSP aprovou (sequência $SEQUENCIA)"
  done
fi

passo 5/6 "confirmar a definição no canal"
if [ "$JA_VALE" = "sim" ]; then
  ok "nada a confirmar"
else
  usar_identidade "${PRIMEIRA[@]}"
  PRONTO=nao
  for i in $(seq 1 10); do
    if peer lifecycle chaincode checkcommitreadiness --channelID "$CANAL" --name "$CHAINCODE" \
         --version "$VERSAO" --sequence "$SEQUENCIA" ${POLITICA[@]+"${POLITICA[@]}"} --output json 2>/dev/null \
         | jq -e '.approvals | to_entries | all(.value)' > /dev/null; then
      PRONTO=sim
      break
    fi
    sleep 3
  done
  [ "$PRONTO" = "sim" ] || falhar "nem todas as organizações aprovaram a definição"
  ok "todas as organizações aprovaram"
  PEERS=()
  for linha in "${ORGANIZACOES[@]}"; do
    ler_org "$linha"
    PEERS+=(--peerAddresses "peer0.$ORG:$PEER_PORTA" --tlsRootCertFiles "$P/organizacoes/$ORG/peers/peer0.$ORG/tls/ca.crt")
  done
  rodar peer lifecycle chaincode commit -o "orderer.cefet:$ORDERER_PORTA" --tls --cafile "$ORDERER_CA" \
    --channelID "$CANAL" --name "$CHAINCODE" --version "$VERSAO" --sequence "$SEQUENCIA" \
    ${POLITICA[@]+"${POLITICA[@]}"} "${PEERS[@]}" 2>&1 | grep -E "committed with status|Error" || true
fi

passo 6/6 "definição que está valendo no canal"
usar_identidade "${PRIMEIRA[@]}"
peer lifecycle chaincode querycommitted --channelID "$CANAL" --name "$CHAINCODE" 2>/dev/null | sed 's/^/      /'
peer lifecycle chaincode querycommitted --channelID "$CANAL" --name "$CHAINCODE" 2>/dev/null \
  | contem "Sequence: $SEQUENCIA" || falhar "a definição não foi confirmada no canal"
printf '%s\n' "$POLITICA_ENDOSSO" > "$POLITICA_ARQ"

echo
echo "Chaincode $CHAINCODE valendo no canal $CANAL. Para testar, veja rede/README.md."
