# shellcheck shell=bash
# Funções usadas pelos scripts da pasta network/.
# Este arquivo não é executado sozinho: os outros scripts fazem "source" dele.

# Pasta onde estão os scripts (network/), descoberta a partir deste arquivo.
PASTA_NETWORK="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$PASTA_NETWORK/config.sh"

TEST_NETWORK="$FABRIC_SAMPLES_DIR/test-network"

# Arquivo onde fica tudo o que os scripts do Fabric imprimem (fora do repositório).
# LOG_ATIVO vira "true" quando o script atual começa a escrever nele.
ARQUIVO_LOG="$FABRIC_SAMPLES_DIR/rede-tcc.log"
LOG_ATIVO=false

# Começa um log novo para esta execução (apaga o da execução anterior).
iniciar_log() {
  echo "=== $1 em $(date) ===" > "$ARQUIVO_LOG" || falhar "Não foi possível criar $ARQUIVO_LOG."
  LOG_ATIVO=true
}

# Mensagens coloridas no terminal.
info()  { echo -e "\033[0;34m[INFO]\033[0m $*"; }
ok()    { echo -e "\033[0;32m[OK]\033[0m $*"; }
aviso() { echo -e "\033[1;33m[AVISO]\033[0m $*"; }

# Mostra o erro, as últimas linhas do log (se houver) e encerra o script.
falhar() {
  echo -e "\033[0;31m[ERRO]\033[0m $*" >&2
  if [ "$LOG_ATIVO" = true ] && [ -f "$ARQUIVO_LOG" ]; then
    echo "Últimas linhas do log ($ARQUIVO_LOG):" >&2
    tail -n 15 "$ARQUIVO_LOG" >&2
  fi
  exit 1
}

# Escolhe o Docker Compose. A test-network prefere o "docker-compose" antigo quando
# ele existe, mas a versão 1 não entende os arquivos atuais. Por isso forçamos o
# "docker compose" (versão 2) sempre que ele estiver disponível.
escolher_compose() {
  if docker compose version >/dev/null 2>&1; then
    export CONTAINER_CLI_COMPOSE="docker compose"
    return 0
  fi
  if command -v docker-compose >/dev/null 2>&1; then
    local versao
    versao=$(docker-compose version --short 2>/dev/null)
    if [[ "$versao" == 2.* || "$versao" == v2.* ]]; then
      export CONTAINER_CLI_COMPOSE="docker-compose"
      return 0
    fi
  fi
  return 1
}

# Diz se a rede está no ar (o orderer é o primeiro contêiner a subir).
rede_no_ar() {
  [ -n "$(docker ps -q --filter "name=^orderer.example.com$" 2>/dev/null)" ]
}

# Proteção para servidor compartilhado: se já existir um contêiner com o nome de
# um dos nossos, mas criado a partir de OUTRA pasta (outro usuário, outra cópia do
# fabric-samples), não mexemos nele. Derrubar a rede apagaria a rede de outra pessoa.
# Devolve 0 se está tudo certo e 1 (com a explicação) se achar contêiner de outra pasta.
conferir_dono_dos_conteineres() {
  local nome pasta
  for nome in $CONTEINERES_REDE; do
    # docker inspect lê a "etiqueta" que o Docker Compose grava em cada contêiner,
    # dizendo de qual pasta ele foi criado. Se o contêiner não existe, pula.
    pasta=$(docker inspect -f '{{ index .Config.Labels "com.docker.compose.project.working_dir" }}' "$nome" 2>/dev/null) || continue
    if [ -n "$pasta" ] && [[ "$pasta" != "$TEST_NETWORK"* ]]; then
      echo -e "\033[0;31m[ERRO]\033[0m O contêiner '$nome' já existe, mas foi criado a partir de '$pasta', e não de '$TEST_NETWORK'. Pode ser a rede de outra pessoa."
      return 1
    fi
  done
  return 0
}

# Prepara o terminal para usar o programa "peer" com as identidades da test-network.
# Depois disso, "setGlobals 1", "setGlobals 2" e "setGlobals 3" trocam de organização.
carregar_variaveis_fabric() {
  cd "$TEST_NETWORK" || falhar "Pasta $TEST_NETWORK não encontrada."
  export PATH="$FABRIC_SAMPLES_DIR/bin:$PATH"
  export FABRIC_CFG_PATH="$FABRIC_SAMPLES_DIR/config/"
  export TEST_NETWORK_HOME="$TEST_NETWORK"
  source ./scripts/envVar.sh
}

# Altura do canal vista pelo peer da organização informada (1, 2 ou 3).
altura_do_canal() {
  setGlobals "$1" >/dev/null 2>&1
  peer channel getinfo -c "$CANAL" 2>/dev/null | sed -n 's/^Blockchain info: //p' | jq -r '.height // empty'
}

# Hash do último bloco visto pelo peer da organização informada.
hash_do_canal() {
  setGlobals "$1" >/dev/null 2>&1
  peer channel getinfo -c "$CANAL" 2>/dev/null | sed -n 's/^Blockchain info: //p' | jq -r '.currentBlockHash // empty'
}
