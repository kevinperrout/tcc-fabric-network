#!/usr/bin/env bash
# Confere se o computador (ou o servidor) tem tudo o que a rede precisa.
# Este script NÃO instala nem altera nada: só olha e mostra o que falta.
# Pode ser rodado a qualquer momento, inclusive com a rede no ar.
#
# Uso: bash network/verificar-ambiente.sh

source "$(dirname "${BASH_SOURCE[0]}")/funcoes.sh"

ERROS=0
erro() { echo -e "\033[0;31m[ERRO]\033[0m $*"; ERROS=$((ERROS + 1)); }

# Versão que um programa informa (procura a linha " Version: x.y.z").
versao_de() { "$@" 2>/dev/null | sed -n 's/^ *Version: v\{0,1\}//p' | head -n 1; }

# Versão de dentro de uma imagem Docker. Se a imagem não existir, não baixa nada:
# só devolve vazio (este script não pode alterar o computador).
versao_da_imagem() {
  local imagem="$1"; shift
  docker image inspect "$imagem" >/dev/null 2>&1 || return 0
  versao_de docker run --rm "$imagem" "$@"
}

echo "== Conferindo o ambiente para a rede do TCC =="
info "fabric-samples esperado em: $FABRIC_SAMPLES_DIR"

# 1. Programas básicos
#    command -v diz se um programa existe no computador.
#    docker: roda os contêineres | git: baixa o fabric-samples | curl: baixa arquivos
#    jq: lê arquivos JSON (configuração do canal) | tar: descompacta os programas do Fabric
for programa in docker git curl jq tar; do
  if command -v "$programa" >/dev/null 2>&1; then
    ok "$programa instalado"
  else
    erro "$programa não encontrado. No Ubuntu/Debian: sudo apt install $programa (o Docker tem instalação própria)"
  fi
done

# Node.js e npm: só são usados para compilar o chaincode (instalar-chaincode.sh)
if command -v npm >/dev/null 2>&1; then
  ok "Node.js $(node -v 2>/dev/null) e npm $(npm -v 2>/dev/null) instalados"
else
  aviso "npm não encontrado: a rede sobe, mas o instalar-chaincode.sh vai precisar do Node.js 18 ou mais novo"
fi

# 2. Docker funcionando sem sudo
#    docker info só responde se o Docker estiver ligado e o usuário tiver permissão.
if docker info >/dev/null 2>&1; then
  ok "Docker respondendo sem sudo"
  DOCKER_OK=true
else
  erro "Docker não respondeu. Confira se ele está ligado e se o usuário está no grupo docker (sudo usermod -aG docker \$USER e depois sair e entrar de novo)"
  DOCKER_OK=false
fi

# 3. Docker Compose versão 2 (sobe vários contêineres de uma vez a partir de arquivos .yaml)
if escolher_compose; then
  ok "Docker Compose: $CONTAINER_CLI_COMPOSE ($($CONTAINER_CLI_COMPOSE version --short 2>/dev/null))"
else
  erro "Docker Compose versão 2 não encontrado (comando 'docker compose')"
fi

# 4. fabric-samples no commit fixado
#    git rev-parse HEAD mostra em qual commit a pasta está.
if [ "$COMMIT_FABRIC_SAMPLES" = "COLOCAR_O_COMMIT_AQUI" ]; then
  erro "COMMIT_FABRIC_SAMPLES ainda não foi preenchido em network/config.sh"
elif [ ! -d "$FABRIC_SAMPLES_DIR/.git" ]; then
  erro "fabric-samples não encontrado em $FABRIC_SAMPLES_DIR. Rode: bash network/instalar-fabric.sh"
else
  COMMIT_ATUAL=$(git -C "$FABRIC_SAMPLES_DIR" rev-parse HEAD 2>/dev/null)
  if [ "$COMMIT_ATUAL" = "$COMMIT_FABRIC_SAMPLES" ]; then
    ok "fabric-samples no commit fixado (${COMMIT_ATUAL:0:7})"
  else
    erro "fabric-samples está no commit ${COMMIT_ATUAL:0:7}, mas o projeto usa ${COMMIT_FABRIC_SAMPLES:0:7}. Para corrigir: git -C $FABRIC_SAMPLES_DIR fetch && git -C $FABRIC_SAMPLES_DIR checkout $COMMIT_FABRIC_SAMPLES"
  fi
fi

# 5. Programas do Fabric (pasta bin) e configuração (pasta config)
#    peer: fala com os peers | fabric-ca-client: pede certificados às CAs
#    configtxgen e configtxlator: criam e leem a configuração do canal
#    osnadmin: coloca o orderer no canal
BIN="$FABRIC_SAMPLES_DIR/bin"
V_PEER=$(versao_de "$BIN/peer" version)
V_CA=$(versao_de "$BIN/fabric-ca-client" version)
if [ "$V_PEER" = "$VERSAO_FABRIC" ]; then ok "peer $V_PEER"; else erro "peer na versão '${V_PEER:-não encontrado}', esperado $VERSAO_FABRIC. Rode: bash network/instalar-fabric.sh"; fi
if [ "$V_CA" = "$VERSAO_FABRIC_CA" ]; then ok "fabric-ca-client $V_CA"; else erro "fabric-ca-client na versão '${V_CA:-não encontrado}', esperado $VERSAO_FABRIC_CA. Rode: bash network/instalar-fabric.sh"; fi
for programa in configtxgen configtxlator osnadmin; do
  [ -x "$BIN/$programa" ] && ok "$programa presente" || erro "$programa não encontrado em $BIN"
done
[ -f "$FABRIC_SAMPLES_DIR/config/core.yaml" ] && ok "pasta config presente" || erro "pasta $FABRIC_SAMPLES_DIR/config não encontrada"

# 6. Imagens Docker. A test-network usa a tag "latest", então conferimos qual versão
#    está de fato por trás dela.
if [ "$DOCKER_OK" = true ]; then
  V_IMG_PEER=$(versao_da_imagem hyperledger/fabric-peer:latest peer version)
  V_IMG_ORD=$(versao_da_imagem hyperledger/fabric-orderer:latest orderer version)
  V_IMG_CA=$(versao_da_imagem hyperledger/fabric-ca:latest fabric-ca-client version)
  [ "$V_IMG_PEER" = "$VERSAO_FABRIC" ] && ok "imagem fabric-peer:latest = $V_IMG_PEER" || erro "imagem fabric-peer:latest na versão '${V_IMG_PEER:-ausente}', esperado $VERSAO_FABRIC. Rode: bash network/instalar-fabric.sh"
  [ "$V_IMG_ORD" = "$VERSAO_FABRIC" ] && ok "imagem fabric-orderer:latest = $V_IMG_ORD" || erro "imagem fabric-orderer:latest na versão '${V_IMG_ORD:-ausente}', esperado $VERSAO_FABRIC. Rode: bash network/instalar-fabric.sh"
  [ "$V_IMG_CA" = "$VERSAO_FABRIC_CA" ] && ok "imagem fabric-ca:latest = $V_IMG_CA" || erro "imagem fabric-ca:latest na versão '${V_IMG_CA:-ausente}', esperado $VERSAO_FABRIC_CA. Rode: bash network/instalar-fabric.sh"

  # Imagens que a rede baixa sozinha na primeira vez. Se faltarem, só avisamos:
  # com internet, o Docker baixa na hora.
  VERSAO_COUCHDB=$(sed -n 's/^ *image: couchdb:\(.*\)$/\1/p' "$TEST_NETWORK/compose/compose-couch.yaml" 2>/dev/null | head -n 1)
  # (Sem o fabric-samples ainda não dá para saber a versão do CouchDB que ele usa.)
  [ -n "$VERSAO_COUCHDB" ] || info "versão do CouchDB: será conhecida depois do instalar-fabric.sh"
  for imagem in ${VERSAO_COUCHDB:+"couchdb:$VERSAO_COUCHDB"} busybox:latest hyperledger/fabric-nodeenv:2.5; do
    docker image inspect "$imagem" >/dev/null 2>&1 && ok "imagem $imagem presente" || aviso "imagem $imagem ainda não baixada (o instalar-fabric.sh baixa)"
  done
fi

# 7. Espaço em disco e memória (só avisos)
#    df mostra o espaço livre na pasta; free mostra a memória do computador.
if [ -d "$FABRIC_SAMPLES_DIR" ]; then
  LIVRE_GB=$(df -Pk "$FABRIC_SAMPLES_DIR" | awk 'NR==2 {print int($4/1024/1024)}')
  [ "${LIVRE_GB:-0}" -ge 5 ] && ok "espaço livre em disco: ${LIVRE_GB} GB" || aviso "pouco espaço em disco: ${LIVRE_GB} GB (recomendado 5 GB ou mais)"
fi
if command -v free >/dev/null 2>&1; then
  MEMORIA_GB=$(free -m | awk '/^Mem:/ {printf "%.1f", $2/1024}')
  aviso_mem=$(free -m | awk '/^Mem:/ {print ($2 < 3500) ? "sim" : "nao"}')
  [ "$aviso_mem" = "nao" ] && ok "memória total: ${MEMORIA_GB} GB" || aviso "pouca memória: ${MEMORIA_GB} GB (recomendado 4 GB ou mais)"
fi

# 8. Portas livres e contêineres de outra pessoa
#    Para saber se uma porta está em uso, tentamos conectar nela: se conectar,
#    algum programa já está escutando ali.
if [ "$DOCKER_OK" = true ]; then
  if rede_no_ar; then
    info "a rede já está no ar, então as portas não foram conferidas (estão em uso pela própria rede)"
  else
    OCUPADAS=""
    for porta in $PORTAS_REDE; do
      if timeout 1 bash -c "echo > /dev/tcp/127.0.0.1/$porta" 2>/dev/null; then
        OCUPADAS="$OCUPADAS $porta"
      fi
    done
    [ -z "$OCUPADAS" ] && ok "todas as portas da rede estão livres" || erro "portas já em uso por outro programa:$OCUPADAS"
  fi
  if conferir_dono_dos_conteineres; then
    ok "nenhum contêiner com nome igual pertence a outra instalação"
  else
    ERROS=$((ERROS + 1))
  fi
fi

echo
if [ "$ERROS" -eq 0 ]; then
  ok "Ambiente pronto para a rede do TCC."
  exit 0
else
  echo -e "\033[0;31m[ERRO]\033[0m $ERROS problema(s) encontrado(s). Corrija e rode este script de novo."
  exit 1
fi
