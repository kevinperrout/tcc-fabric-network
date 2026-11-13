#!/usr/bin/env bash
# Camada 1: a organização CEFET.
# Liga a CA do CEFET e emite os certificados do orderer e do administrador do CEFET.
# Uso: rede/cefet/2-subir-ca.sh
source "$(dirname "$0")/../funcoes.sh"
carregar_cefet

echo "== Rede do CEFET: CA e certificados"
O=$CEFET_ORG
COMPOSE="$PASTA_CEFET/compose/rede-cefet.yaml"
NOMES="C=BR,ST=$CEFET_ESTADO,L=$CEFET_CIDADE,O=$CEFET_NOME"

passo 1/6 "nomes da rede do CEFET no /etc/hosts"
garantir_nomes "$IP_REDE" ca.cefet orderer.cefet

passo 2/6 "configuração da CA do CEFET"
if [ -f "$O/ca/fabric-ca-server-config.yaml" ]; then
  ok "já existe: $O/ca/fabric-ca-server-config.yaml"
else
  configurar_ca "$O/ca" cefet "$CA_CEFET_PORTA" "$CA_CEFET_PORTA_OPS" "$CEFET_ESTADO" "$CEFET_CIDADE" "$CEFET_NOME" Infraestrutura
fi

passo 3/6 "arquivo do Docker Compose da rede do CEFET (CA e orderer)"
mkdir -p "$PASTA_CEFET/compose"
cat > "$COMPOSE" <<FIM
# Rede do CEFET: a parte comum a todos os projetos.
name: rede-cefet

networks:
  rede-cefet:
    name: rede-cefet

volumes:
  orderer.cefet:

services:
  ca.cefet:
    image: hyperledger/fabric-ca:$CA_VERSAO
    container_name: ca.cefet
    hostname: ca.cefet
    command: fabric-ca-server start
    environment:
      - FABRIC_CA_HOME=/etc/hyperledger/fabric-ca-server
    volumes:
      - ../organizacoes/cefet/ca:/etc/hyperledger/fabric-ca-server
    ports:
      - "$CA_CEFET_PORTA:$CA_CEFET_PORTA"
      - "$CA_CEFET_PORTA_OPS:$CA_CEFET_PORTA_OPS"
    networks:
      - rede-cefet
    restart: unless-stopped

  orderer.cefet:
    image: hyperledger/fabric-orderer:$FABRIC_VERSAO
    container_name: orderer.cefet
    hostname: orderer.cefet
    command: orderer
    environment:
      - FABRIC_LOGGING_SPEC=INFO
      - ORDERER_GENERAL_LISTENADDRESS=0.0.0.0
      - ORDERER_GENERAL_LISTENPORT=$ORDERER_PORTA
      - ORDERER_GENERAL_LOCALMSPID=CefetMSP
      - ORDERER_GENERAL_LOCALMSPDIR=/var/hyperledger/orderer/msp
      - ORDERER_GENERAL_TLS_ENABLED=true
      - ORDERER_GENERAL_TLS_PRIVATEKEY=/var/hyperledger/orderer/tls/server.key
      - ORDERER_GENERAL_TLS_CERTIFICATE=/var/hyperledger/orderer/tls/server.crt
      - ORDERER_GENERAL_TLS_ROOTCAS=[/var/hyperledger/orderer/tls/ca.crt]
      - ORDERER_GENERAL_CLUSTER_CLIENTCERTIFICATE=/var/hyperledger/orderer/tls/server.crt
      - ORDERER_GENERAL_CLUSTER_CLIENTPRIVATEKEY=/var/hyperledger/orderer/tls/server.key
      - ORDERER_GENERAL_CLUSTER_ROOTCAS=[/var/hyperledger/orderer/tls/ca.crt]
      - ORDERER_GENERAL_BOOTSTRAPMETHOD=none
      - ORDERER_CHANNELPARTICIPATION_ENABLED=true
      - ORDERER_ADMIN_TLS_ENABLED=true
      - ORDERER_ADMIN_TLS_CERTIFICATE=/var/hyperledger/orderer/tls/server.crt
      - ORDERER_ADMIN_TLS_PRIVATEKEY=/var/hyperledger/orderer/tls/server.key
      - ORDERER_ADMIN_TLS_ROOTCAS=[/var/hyperledger/orderer/tls/ca.crt]
      - ORDERER_ADMIN_TLS_CLIENTROOTCAS=[/var/hyperledger/orderer/tls/ca.crt]
      - ORDERER_ADMIN_LISTENADDRESS=0.0.0.0:$ORDERER_PORTA_ADMIN
      - ORDERER_OPERATIONS_LISTENADDRESS=0.0.0.0:$ORDERER_PORTA_OPS
      - ORDERER_METRICS_PROVIDER=prometheus
    volumes:
      - ../organizacoes/cefet/orderers/orderer.cefet/msp:/var/hyperledger/orderer/msp:ro
      - ../organizacoes/cefet/orderers/orderer.cefet/tls:/var/hyperledger/orderer/tls:ro
      - orderer.cefet:/var/hyperledger/production/orderer
    ports:
      - "$ORDERER_PORTA:$ORDERER_PORTA"
      - "$ORDERER_PORTA_ADMIN:$ORDERER_PORTA_ADMIN"
      - "$ORDERER_PORTA_OPS:$ORDERER_PORTA_OPS"
    networks:
      - rede-cefet
    restart: unless-stopped
FIM
arquivo_gerado "$COMPOSE"

passo 4/6 "ligar a CA do CEFET"
rodar docker compose -f "$COMPOSE" up -d ca.cefet
esperar_saude ca.cefet "$CA_CEFET_PORTA_OPS"

passo 5/6 "registrador, MSP do CEFET e cadastros"
preparar_msp_org "$O" cefet "$CA_CEFET_PORTA"
cadastrar "$O" cefet orderer.cefet orderer
cadastrar "$O" cefet admin.cefet admin

passo 6/6 "certificados do orderer e do administrador"
matricular "$O" cefet "$CA_CEFET_PORTA" orderer.cefet "$O/orderers/orderer.cefet" "$NOMES" tls_servidor
matricular "$O" cefet "$CA_CEFET_PORTA" admin.cefet "$O/usuarios/Admin@cefet" "$NOMES" tls_cliente
rodar openssl verify -CAfile "$O/ca/ca-cert.pem" \
  "$O/orderers/orderer.cefet/msp/signcerts/cert.pem" "$O/orderers/orderer.cefet/tls/server.crt" \
  "$O/usuarios/Admin@cefet/msp/signcerts/cert.pem" "$O/usuarios/Admin@cefet/tls/client.crt" | sed "s|$O/|      |"

echo
echo "CA do CEFET no ar e certificados prontos. Próximo: rede/cefet/3-subir-orderer.sh"
