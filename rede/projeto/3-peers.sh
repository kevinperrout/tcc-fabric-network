#!/usr/bin/env bash
# Camada 3, parte 3: os peers do projeto.
# Liga os bancos (CouchDB) e os peers, e coloca cada peer no canal do projeto.
# Também serve para o peer de uma organização que entrou depois no canal
# (adicionar-organizacao.sh): os peers que já estão no canal não mudam.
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
  esperar_peer "peer0.$ORG"
  if peer channel list 2>/dev/null | contem -x "$CANAL"; then
    ok "peer0.$ORG já está no canal"
  else
    rodar peer channel join -b "$BLOCO" 2>&1 | grep -E "Successfully|Error" || true
    peer channel list 2>/dev/null | contem -x "$CANAL" || falhar "o peer0.$ORG não entrou no canal $CANAL"
    ok "peer0.$ORG entrou no canal"
  fi
done

passo 3/3 "altura e hash do canal em cada peer"
# Um peer que acabou de entrar num canal antigo recebe os blocos do orderer aos
# poucos; espera (até 2 minutos) todos chegarem à mesma altura. Enquanto o peer novo
# não chega ao bloco em que a organização dele entrou no canal, ele ainda não
# reconhece o administrador da própria organização e não responde à consulta.
IGUAIS=nao
for i in $(seq 1 60); do
  alturas=()
  for linha in "${ORGANIZACOES[@]}"; do
    ler_org "$linha"
    usar_identidade "$ORG" "$MSP" "$PEER_PORTA"
    a=$(peer channel getinfo -c "$CANAL" 2>/dev/null | sed 's/Blockchain info: //' | jq -r '.height' 2>/dev/null || true)
    alturas+=("${a:-?}")
  done
  if [ "$(printf '%s\n' "${alturas[@]}" | sort -u | wc -l)" = "1" ] && [ "${alturas[0]}" != "?" ]; then
    IGUAIS=sim
    break
  fi
  [ "$i" = "1" ] && echo "      esperando os peers chegarem à mesma altura: ${alturas[*]}"
  sleep 2
done
for linha in "${ORGANIZACOES[@]}"; do
  ler_org "$linha"
  usar_identidade "$ORG" "$MSP" "$PEER_PORTA"
  info=$(peer channel getinfo -c "$CANAL" 2>/dev/null | sed 's/Blockchain info: //' || true)
  echo "      peer0.$ORG: ${info:-ainda recebendo os blocos do canal}"
done

echo
if [ "$IGUAIS" = "sim" ]; then
  echo "Peers no canal. Próximo: rede/projeto/4-chaincode.sh $PROJETO"
else
  aviso "nem todos os peers chegaram à mesma altura. Um peer que acabou de entrar pode demorar"
  aviso "alguns minutos (veja \"Adicionar ou remover uma organização\" no rede/README.md)."
  echo "Rode este script de novo daqui a pouco para conferir; quando as alturas forem iguais: rede/projeto/4-chaincode.sh $PROJETO"
fi
