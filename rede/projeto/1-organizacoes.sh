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
# O modelo do arquivo está na função gravar_compose_projeto, em rede/funcoes.sh
gravar_compose_projeto "$COMPOSE"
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
