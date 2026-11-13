#!/usr/bin/env bash
# Camada 0: prepara a máquina da rede.
# Confere os programas da máquina e baixa os programas e as imagens do Fabric.
# Uso: rede/cefet/1-preparar-maquina.sh
source "$(dirname "$0")/../funcoes.sh"
carregar_cefet sem_senhas

echo "== Rede do CEFET: preparar a máquina"

passo 1/4 "programas da máquina"
for c in docker curl jq git openssl; do
  command -v "$c" > /dev/null || falhar "o programa $c não está instalado (sudo apt install -y $c; o Docker vem do repositório oficial, https://docs.docker.com/engine/install/)"
done
docker compose version > /dev/null 2>&1 || falhar "o Docker Compose não está instalado (pacote docker-compose-plugin)"
docker info > /dev/null 2>&1 || falhar "o Docker não respondeu. Confira se ele está ligado e se o seu usuário está no grupo docker (sudo usermod -aG docker \$USER e entrar de novo)"
ok "Docker $(docker version --format '{{.Server.Version}}'), Compose $(docker compose version --short), $(jq --version)"

passo 2/4 "programas do Fabric em $FABRIC_DIR"
if [ -x "$FABRIC_DIR/bin/peer" ] && peer version 2>/dev/null | contem "Version: v$FABRIC_VERSAO" \
   && fabric-ca-client version 2>/dev/null | contem "Version: v$CA_VERSAO"; then
  ok "Fabric $FABRIC_VERSAO e Fabric CA $CA_VERSAO já instalados"
else
  mkdir -p "$FABRIC_DIR"
  cd "$FABRIC_DIR"
  rodar curl -sSLO https://raw.githubusercontent.com/hyperledger/fabric/main/scripts/install-fabric.sh
  chmod +x install-fabric.sh
  rodar ./install-fabric.sh --fabric-version "$FABRIC_VERSAO" --ca-version "$CA_VERSAO" binary
  ok "programas baixados em $FABRIC_DIR/bin e configurações de exemplo em $FABRIC_DIR/config"
fi

passo 3/4 "imagens Docker"
faltam_fabric=0
for i in fabric-peer fabric-orderer fabric-ccenv fabric-baseos; do
  docker image inspect "hyperledger/$i:$FABRIC_VERSAO" > /dev/null 2>&1 || faltam_fabric=1
done
docker image inspect "hyperledger/fabric-ca:$CA_VERSAO" > /dev/null 2>&1 || faltam_fabric=1
if [ "$faltam_fabric" = "1" ]; then
  cd "$FABRIC_DIR"
  [ -x install-fabric.sh ] || rodar curl -sSLO https://raw.githubusercontent.com/hyperledger/fabric/main/scripts/install-fabric.sh
  chmod +x install-fabric.sh
  rodar ./install-fabric.sh --fabric-version "$FABRIC_VERSAO" --ca-version "$CA_VERSAO" docker
fi
for i in "hyperledger/fabric-nodeenv:$NODEENV_VERSAO" "couchdb:$COUCHDB_VERSAO" "$NODE_IMAGEM"; do
  docker image inspect "$i" > /dev/null 2>&1 || rodar docker pull "$i"
done
ok "imagens prontas:"
docker images --format '      {{.Repository}}:{{.Tag}}' | grep -E "hyperledger/fabric-(peer|orderer|ccenv|baseos|ca|nodeenv)|couchdb|node" | sort -u || true

passo 4/4 "caminho dos programas"
# A pasta pode estar escrita no ~/.bashrc com o caminho completo, com $HOME ou com ~
pasta_home=${FABRIC_DIR/#$HOME/\$HOME}
pasta_til=${FABRIC_DIR/#$HOME/\~}
if grep -qF -e "$FABRIC_DIR/bin" -e "$pasta_home/bin" -e "$pasta_til/bin" "$HOME/.bashrc" 2>/dev/null; then
  ok "o ~/.bashrc já coloca $FABRIC_DIR/bin no caminho"
else
  echo "export PATH=$pasta_home/bin:\$PATH" >> "$HOME/.bashrc"
  ok "acrescentado ao ~/.bashrc; vale nos próximos terminais"
fi
peer version | sed -n '2p' | sed 's/^/      peer: /'
fabric-ca-client version | sed -n '2p' | sed 's/^/      fabric-ca-client: /'

echo
echo "Máquina pronta. Próximo: rede/cefet/2-subir-ca.sh"
