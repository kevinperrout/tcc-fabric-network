#!/usr/bin/env bash
# Camada 3, parte 1: as organizações do projeto.
# Grava o Docker Compose do projeto; liga a CA de cada organização; cadastra e
# matricula o peer, o administrador e o usuário de cada uma.
# Uso: rede/projeto/1-organizacoes.sh <projeto>      (ex.: lista-espera)
source "$(dirname "$0")/../funcoes.sh"
carregar_cefet

echo "== Projeto: organizações"
carregar_projeto "${1:-}"
COMPOSE="$P/compose/$PROJETO.yaml"

passo 1/5 "nomes das CAs e dos peers no /etc/hosts"
nomes=()
for linha in "${ORGANIZACOES[@]}"; do
  ler_org "$linha"
  nomes+=("ca.$ORG" "peer0.$ORG")
done
garantir_nomes "$IP_REDE" "${nomes[@]}"

passo 2/5 "configuração da CA de cada organização"
for linha in "${ORGANIZACOES[@]}"; do
  ler_org "$linha"
  if [ -f "$P/organizacoes/$ORG/ca/fabric-ca-server-config.yaml" ]; then
    ok "já existe a configuração da ca.$ORG"
  else
    configurar_ca "$P/organizacoes/$ORG/ca" "$ORG" "$CA_PORTA" "$CA_OPS" "$ESTADO" "$CIDADE" "$NOME_ORG" CA
  fi
done

passo 3/5 "arquivo do Docker Compose do projeto (CAs, bancos e peers)"
mkdir -p "$P/compose"
{
  cat <<FIM
# Projeto $PROJETO: os contêineres das organizações do projeto.
# Eles entram na rede Docker do CEFET, onde está o orderer.
name: $PROJETO

networks:
  rede-cefet:
    name: rede-cefet
    external: true

volumes:
FIM
  for linha in "${ORGANIZACOES[@]}"; do
    ler_org "$linha"
    echo "  peer0.$ORG:"
  done
  echo
  echo "services:"
  for linha in "${ORGANIZACOES[@]}"; do
    ler_org "$linha"
    cat <<FIM
  ca.$ORG:
    image: hyperledger/fabric-ca:$CA_VERSAO
    container_name: ca.$ORG
    hostname: ca.$ORG
    command: fabric-ca-server start
    environment:
      - FABRIC_CA_HOME=/etc/hyperledger/fabric-ca-server
    volumes:
      - ../organizacoes/$ORG/ca:/etc/hyperledger/fabric-ca-server
    ports:
      - "$CA_PORTA:$CA_PORTA"
      - "$CA_OPS:$CA_OPS"
    networks:
      - rede-cefet
    restart: unless-stopped

FIM
    if [ -n "$COUCH_PORTA" ]; then
      cat <<FIM
  # Banco de estado do peer0.$ORG. Porta aberta só dentro da máquina (127.0.0.1).
  couchdb.$ORG:
    image: couchdb:$COUCHDB_VERSAO
    container_name: couchdb.$ORG
    hostname: couchdb.$ORG
    environment:
      - COUCHDB_USER=$COUCHDB_USUARIO
      - COUCHDB_PASSWORD=$COUCHDB_SENHA
    ports:
      - "127.0.0.1:$COUCH_PORTA:5984"
    networks:
      - rede-cefet
    restart: unless-stopped

FIM
    fi
    cat <<FIM
  peer0.$ORG:
    image: hyperledger/fabric-peer:$FABRIC_VERSAO
    container_name: peer0.$ORG
    hostname: peer0.$ORG
    command: peer node start
    environment:
      - FABRIC_LOGGING_SPEC=INFO
      - CORE_PEER_ID=peer0.$ORG
      - CORE_PEER_ADDRESS=peer0.$ORG:$PEER_PORTA
      - CORE_PEER_LISTENADDRESS=0.0.0.0:$PEER_PORTA
      - CORE_PEER_CHAINCODEADDRESS=peer0.$ORG:$((PEER_PORTA + 1))
      - CORE_PEER_CHAINCODELISTENADDRESS=0.0.0.0:$((PEER_PORTA + 1))
      - CORE_PEER_GOSSIP_BOOTSTRAP=peer0.$ORG:$PEER_PORTA
      - CORE_PEER_GOSSIP_EXTERNALENDPOINT=peer0.$ORG:$PEER_PORTA
      - CORE_PEER_LOCALMSPID=$MSP
      - CORE_PEER_MSPCONFIGPATH=/etc/hyperledger/fabric/msp
      - CORE_PEER_TLS_ENABLED=true
      - CORE_PEER_TLS_CERT_FILE=/etc/hyperledger/fabric/tls/server.crt
      - CORE_PEER_TLS_KEY_FILE=/etc/hyperledger/fabric/tls/server.key
      - CORE_PEER_TLS_ROOTCERT_FILE=/etc/hyperledger/fabric/tls/ca.crt
      - CORE_OPERATIONS_LISTENADDRESS=0.0.0.0:$PEER_OPS
      - CORE_METRICS_PROVIDER=prometheus
FIM
    if [ -n "$COUCH_PORTA" ]; then
      cat <<FIM
      - CORE_LEDGER_STATE_STATEDATABASE=CouchDB
      - CORE_LEDGER_STATE_COUCHDBCONFIG_COUCHDBADDRESS=couchdb.$ORG:5984
      - CORE_LEDGER_STATE_COUCHDBCONFIG_USERNAME=$COUCHDB_USUARIO
      - CORE_LEDGER_STATE_COUCHDBCONFIG_PASSWORD=$COUCHDB_SENHA
FIM
    fi
    cat <<FIM
      - CORE_VM_ENDPOINT=unix:///host/var/run/docker.sock
      - CORE_VM_DOCKER_HOSTCONFIG_NETWORKMODE=rede-cefet
      - CORE_CHAINCODE_EXECUTETIMEOUT=300s
    volumes:
      - ../organizacoes/$ORG/peers/peer0.$ORG/msp:/etc/hyperledger/fabric/msp:ro
      - ../organizacoes/$ORG/peers/peer0.$ORG/tls:/etc/hyperledger/fabric/tls:ro
      - peer0.$ORG:/var/hyperledger/production
      - /var/run/docker.sock:/host/var/run/docker.sock
    ports:
      - "$PEER_PORTA:$PEER_PORTA"
      - "$PEER_OPS:$PEER_OPS"
FIM
    if [ -n "$COUCH_PORTA" ]; then
      cat <<FIM
    depends_on:
      - couchdb.$ORG
FIM
    fi
    cat <<FIM
    networks:
      - rede-cefet
    restart: unless-stopped

FIM
  done
} > "$COMPOSE"
arquivo_gerado "$COMPOSE"

passo 4/5 "ligar as CAs"
cas=()
for linha in "${ORGANIZACOES[@]}"; do
  ler_org "$linha"
  cas+=("ca.$ORG")
done
rodar docker compose -f "$COMPOSE" up -d "${cas[@]}"
for linha in "${ORGANIZACOES[@]}"; do
  ler_org "$linha"
  esperar_saude "ca.$ORG" "$CA_OPS"
done

passo 5/5 "identidades de cada organização: peer, administrador e usuário"
for linha in "${ORGANIZACOES[@]}"; do
  ler_org "$linha"
  O="$P/organizacoes/$ORG"
  NOMES="C=BR,ST=$ESTADO,L=$CIDADE,O=$NOME_ORG"
  echo "   --- $ORG ($MSP)"
  preparar_msp_org "$O" "$ORG" "$CA_PORTA"
  cadastrar "$O" "$ORG" "peer0.$ORG" peer
  cadastrar "$O" "$ORG" "admin.$ORG" admin
  cadastrar "$O" "$ORG" "user1.$ORG" client
  matricular "$O" "$ORG" "$CA_PORTA" "peer0.$ORG" "$O/peers/peer0.$ORG" "$NOMES" tls_servidor
  matricular "$O" "$ORG" "$CA_PORTA" "admin.$ORG" "$O/usuarios/Admin@$ORG" "$NOMES"
  matricular "$O" "$ORG" "$CA_PORTA" "user1.$ORG" "$O/usuarios/User1@$ORG" "$NOMES"
  rodar openssl verify -CAfile "$O/ca/ca-cert.pem" \
    "$O/peers/peer0.$ORG/msp/signcerts/cert.pem" "$O/peers/peer0.$ORG/tls/server.crt" \
    "$O/usuarios/Admin@$ORG/msp/signcerts/cert.pem" "$O/usuarios/User1@$ORG/msp/signcerts/cert.pem" | sed "s|$O/|      |"
done

echo
echo "Organizações prontas. Próximo: rede/projeto/2-canal.sh $PROJETO"
