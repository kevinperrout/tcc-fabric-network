#!/usr/bin/env bash
# Camada 3, parte 3: os peers do projeto.
# Liga os bancos (CouchDB) e os peers, e coloca cada peer no canal do projeto.
# Uso: rede/projeto/3-peers.sh <projeto>      (ex.: lista-espera)
source "$(dirname "$0")/../funcoes.sh"
carregar_cefet

echo "== Projeto: peers"
carregar_projeto "${1:-}"
COMPOSE="$P/compose/$PROJETO.yaml"
BLOCO="$P/canal/$CANAL.block"

passo 1/3 "ligar os bancos e os peers"
[ -f "$COMPOSE" ] || falhar "falta $COMPOSE. Rode antes: rede/projeto/1-organizacoes.sh $PROJETO"
[ -s "$BLOCO" ] || falhar "falta o bloco do canal. Rode antes: rede/projeto/2-canal.sh $PROJETO"
rodar docker compose -f "$COMPOSE" up -d
for linha in "${ORGANIZACOES[@]}"; do
  ler_org "$linha"
  esperar_saude "peer0.$ORG" "$PEER_OPS"
done

passo 2/3 "cada peer entra no canal $CANAL (com o administrador da própria organização)"
for linha in "${ORGANIZACOES[@]}"; do
  ler_org "$linha"
  usar_identidade "$ORG" "$MSP" "$PEER_PORTA"
  if peer channel list 2>/dev/null | contem -x "$CANAL"; then
    ok "peer0.$ORG já está no canal"
  else
    rodar peer channel join -b "$BLOCO" 2>&1 | grep -E "Successfully|Error" || true
    peer channel list 2>/dev/null | contem -x "$CANAL" || falhar "o peer0.$ORG não entrou no canal $CANAL"
    ok "peer0.$ORG entrou no canal"
  fi
done

passo 3/3 "altura e hash do canal em cada peer"
for linha in "${ORGANIZACOES[@]}"; do
  ler_org "$linha"
  usar_identidade "$ORG" "$MSP" "$PEER_PORTA"
  echo "      peer0.$ORG: $(peer channel getinfo -c "$CANAL" 2>/dev/null | sed 's/Blockchain info: //')"
done

echo
echo "Peers no canal. Próximo: rede/projeto/4-chaincode.sh $PROJETO"
