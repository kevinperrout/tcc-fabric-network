#!/usr/bin/env bash
# Instala o que a rede precisa, nas versões fixadas em config.sh:
#   1. fabric-samples no commit testado pela dupla;
#   2. programas do Fabric (peer, configtxgen, fabric-ca-client...) na pasta bin;
#   3. imagens Docker do Fabric e as que a rede usa (CouchDB, busybox, nodeenv).
# Pode ser rodado mais de uma vez: o que já estiver certo é pulado.
# Não usa sudo e não mexe em nada fora da pasta do fabric-samples e do Docker.
#
# Pré-requisitos (instalados pelo administrador): Docker com Compose v2, git, curl, jq e tar.
#
# Uso: bash network/instalar-fabric.sh

source "$(dirname "${BASH_SOURCE[0]}")/funcoes.sh"

echo "== Instalando o Fabric $VERSAO_FABRIC (CA $VERSAO_FABRIC_CA) =="

# 0. Conferências antes de começar
for programa in docker git curl tar jq; do
  command -v "$programa" >/dev/null 2>&1 || falhar "$programa não encontrado. Peça ao administrador para instalar."
done
docker info >/dev/null 2>&1 || falhar "Docker não respondeu sem sudo. Confira se ele está ligado e se o usuário está no grupo docker."
[ "$COMMIT_FABRIC_SAMPLES" != "COLOCAR_O_COMMIT_AQUI" ] || falhar "Preencha COMMIT_FABRIC_SAMPLES em network/config.sh antes de instalar."

# 1. fabric-samples (exemplos oficiais, incluindo a test-network que usamos)
#    git clone baixa o repositório; git checkout coloca a pasta no commit fixado.
if [ -d "$FABRIC_SAMPLES_DIR" ]; then
  [ -d "$FABRIC_SAMPLES_DIR/.git" ] || falhar "$FABRIC_SAMPLES_DIR existe, mas não é um repositório git. Nada foi alterado."
  COMMIT_ATUAL=$(git -C "$FABRIC_SAMPLES_DIR" rev-parse HEAD)
  if [ "$COMMIT_ATUAL" = "$COMMIT_FABRIC_SAMPLES" ]; then
    ok "fabric-samples já está no commit fixado (${COMMIT_ATUAL:0:7})"
  else
    # Não trocamos de commit sozinhos: a pasta pode ser de outra pessoa ou ter alterações.
    falhar "$FABRIC_SAMPLES_DIR está no commit ${COMMIT_ATUAL:0:7}, e o projeto usa ${COMMIT_FABRIC_SAMPLES:0:7}. Nada foi alterado. Se a pasta for só do TCC, rode: git -C $FABRIC_SAMPLES_DIR fetch && git -C $FABRIC_SAMPLES_DIR checkout $COMMIT_FABRIC_SAMPLES"
  fi
else
  info "Baixando o fabric-samples em $FABRIC_SAMPLES_DIR"
  git clone -q https://github.com/hyperledger/fabric-samples.git "$FABRIC_SAMPLES_DIR" || falhar "Não foi possível baixar o fabric-samples (internet ou proxy?)."
  git -C "$FABRIC_SAMPLES_DIR" checkout -q "$COMMIT_FABRIC_SAMPLES" || falhar "Commit $COMMIT_FABRIC_SAMPLES não encontrado no fabric-samples."
  ok "fabric-samples baixado no commit ${COMMIT_FABRIC_SAMPLES:0:7}"
fi

# 2 e 3. Programas e imagens do Fabric, com o script oficial (install-fabric.sh)
#    baixado da mesma versão do Fabric que usamos.
#    "binary" baixa os programas (pasta bin) e os arquivos de configuração (pasta config).
#    "docker" baixa as imagens dos peers, do orderer e da CA.
versao_de() { "$@" 2>/dev/null | sed -n 's/^ *Version: v\{0,1\}//p' | head -n 1; }
V_PEER=$(versao_de "$FABRIC_SAMPLES_DIR/bin/peer" version)
V_CA=$(versao_de "$FABRIC_SAMPLES_DIR/bin/fabric-ca-client" version)

PASTA_TEMP=$(mktemp -d)
trap 'rm -rf "$PASTA_TEMP"' EXIT
URL_INSTALADOR="https://raw.githubusercontent.com/hyperledger/fabric/v${VERSAO_FABRIC}/scripts/install-fabric.sh"
curl -sSLf "$URL_INSTALADOR" -o "$PASTA_TEMP/install-fabric.sh" || falhar "Não foi possível baixar $URL_INSTALADOR (internet ou proxy?)."

# O script oficial coloca bin/ e config/ na pasta onde ele é rodado.
cd "$FABRIC_SAMPLES_DIR" || falhar "Não foi possível entrar em $FABRIC_SAMPLES_DIR."
if [ "$V_PEER" = "$VERSAO_FABRIC" ] && [ "$V_CA" = "$VERSAO_FABRIC_CA" ]; then
  ok "programas do Fabric já estão nas versões certas"
else
  info "Baixando os programas do Fabric (pasta bin e config)"
  bash "$PASTA_TEMP/install-fabric.sh" --fabric-version "$VERSAO_FABRIC" --ca-version "$VERSAO_FABRIC_CA" binary >"$PASTA_TEMP/binarios.log" 2>&1
  V_PEER=$(versao_de "$FABRIC_SAMPLES_DIR/bin/peer" version)
  [ "$V_PEER" = "$VERSAO_FABRIC" ] || { tail -n 15 "$PASTA_TEMP/binarios.log"; falhar "Os programas do Fabric não foram instalados corretamente."; }
  ok "programas do Fabric instalados"
fi

info "Baixando as imagens Docker do Fabric (pode demorar na primeira vez)"
bash "$PASTA_TEMP/install-fabric.sh" --fabric-version "$VERSAO_FABRIC" --ca-version "$VERSAO_FABRIC_CA" docker >"$PASTA_TEMP/imagens.log" 2>&1
# O script oficial não para quando um download falha, então conferimos imagem por imagem.
for imagem in fabric-peer fabric-orderer fabric-ccenv fabric-baseos; do
  docker image inspect "hyperledger/$imagem:$VERSAO_FABRIC" >/dev/null 2>&1 || { tail -n 15 "$PASTA_TEMP/imagens.log"; falhar "Imagem hyperledger/$imagem:$VERSAO_FABRIC não foi baixada."; }
done
docker image inspect "hyperledger/fabric-ca:$VERSAO_FABRIC_CA" >/dev/null 2>&1 || falhar "Imagem hyperledger/fabric-ca:$VERSAO_FABRIC_CA não foi baixada."
ok "imagens do Fabric baixadas"

# docker pull baixa uma imagem. Estas são as imagens que a rede usaria na primeira subida. Baixamos agora para descobrir
# qualquer problema de internet antes, e não no meio da subida da rede.
VERSAO_COUCHDB=$(sed -n 's/^ *image: couchdb:\(.*\)$/\1/p' "$TEST_NETWORK/compose/compose-couch.yaml" | head -n 1)
for imagem in "couchdb:$VERSAO_COUCHDB" busybox:latest hyperledger/fabric-nodeenv:2.5; do
  docker pull -q "$imagem" >/dev/null 2>&1 || falhar "Não foi possível baixar a imagem $imagem."
  ok "imagem $imagem baixada"
done

echo
ok "Instalação concluída. Confira com: bash network/verificar-ambiente.sh"
