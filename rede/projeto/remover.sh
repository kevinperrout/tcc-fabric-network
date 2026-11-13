#!/usr/bin/env bash
# Tira o projeto da rede: o orderer deixa de atender o canal, os contêineres do
# projeto são derrubados e a pasta do projeto (certificados e blocos) é APAGADA.
# A rede do CEFET e os outros projetos continuam funcionando.
# Uso: rede/projeto/remover.sh <projeto>      (ex.: exemplo)
source "$(dirname "$0")/../funcoes.sh"
carregar_cefet

echo "== Projeto: remover"
carregar_projeto "${1:-}"
COMPOSE="$P/compose/$PROJETO.yaml"

passo 1/4 "confirmação"
echo "   Isto tira o canal $CANAL do orderer e apaga os contêineres e a pasta $P."
read -r -p "   Digite o nome do projeto ($PROJETO) para confirmar: " resposta
[ "$resposta" = "$PROJETO" ] || falhar "cancelado"

passo 2/4 "o orderer deixa de atender o canal $CANAL"
if curl -s "http://localhost:$ORDERER_PORTA_OPS/healthz" > /dev/null 2>&1 \
   && osnadmin_cefet channel list --channelID "$CANAL" 2>/dev/null | contem "Status: 200"; then
  osnadmin_cefet channel remove --channelID "$CANAL"
else
  ok "o orderer não atende o canal $CANAL (ou não está no ar)"
fi
# O orderer apaga os blocos do canal, mas deixa o registro do Raft (WAL e
# snapshot) do canal. Se um canal com o mesmo nome for criado de novo, o orderer
# encontra esse registro antigo, os blocos não batem e ele para (panic). Por isso
# o registro é apagado aqui, dentro do volume do orderer.
if docker volume inspect rede-cefet_orderer.cefet > /dev/null 2>&1; then
  rodar docker run --rm -v rede-cefet_orderer.cefet:/dados "$NODE_IMAGEM" \
    rm -rf "/dados/etcdraft/wal/$CANAL" "/dados/etcdraft/snapshot/$CANAL"
  ok "registro do Raft do canal $CANAL apagado do volume do orderer"
fi

passo 3/4 "derrubar os contêineres do projeto"
if [ -f "$COMPOSE" ]; then
  rodar docker compose -f "$COMPOSE" down -v
fi
for linha in "${ORGANIZACOES[@]}"; do
  ler_org "$linha"
  # Contêineres e imagens que o peer criou para o chaincode
  conteineres=$(docker ps -aq --filter "name=dev-peer0.$ORG-")
  [ -z "$conteineres" ] || rodar docker rm -f $conteineres > /dev/null
  imagens=$(docker images --filter "reference=dev-peer0.$ORG-*" --format '{{.Repository}}:{{.Tag}}')
  [ -z "$imagens" ] || rodar docker rmi $imagens > /dev/null
done
limpar_sobras_montagem
ok "contêineres do projeto removidos"

passo 4/4 "apagar a pasta do projeto"
apagar_pasta "$P"

echo
echo "Projeto $PROJETO removido. A rede do CEFET continua no ar."
