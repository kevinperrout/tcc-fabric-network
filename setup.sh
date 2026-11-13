#!/usr/bin/env bash
# ==============================================================================
# Script de Instalacao e Preparacao do Ambiente — TCC 2 (CEFET/RJ)
# Projeto: Rastreabilidade e Auditoria do SNT com Hyperledger Fabric
# Autores: Kevin Perrout & Vinicius Maçulo
# ==============================================================================

set -euo pipefail

# Cores para saida no terminal
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m'

info()  { echo -e "${BLUE}[INFO]${NC} $1"; }
ok()    { echo -e "${GREEN}[OK]${NC} $1"; }
warn()  { echo -e "${YELLOW}[AVISO]${NC} $1"; }
err()   { echo -e "${RED}[ERRO]${NC} $1" >&2; exit 1; }

# Parametros aceitos
INSTALAR_FABRIC=false
SUBIR_SERVICOS=false

for arg in "$@"; do
  case $arg in
    --fabric|--all)
      INSTALAR_FABRIC=true
      shift
      ;;
    --start|--up)
      SUBIR_SERVICOS=true
      shift
      ;;
    --help|-h)
      echo "Uso: ./setup.sh [opcoes]"
      echo ""
      echo "Opcoes:"
      echo "  --start, --up     Faz o setup e ja inicia a API e o Portal via docker compose"
      echo "  --fabric, --all   Tambem executa rede/cefet/1-preparar-maquina.sh para instalar binarios e imagens do Fabric"
      echo "  --help, -h        Exibe esta ajuda"
      exit 0
      ;;
    *)
      ;;
  esac
done

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

echo "======================================================================"
echo "  Preparando servidor para o TCC 2 (SNT + Hyperledger Fabric)"
echo "======================================================================"

# ------------------------------------------------------------------------------
# 1. Privilegios e Sudo
# ------------------------------------------------------------------------------
SUDO=""
if [ "$(id -u)" -ne 0 ]; then
  if command -v sudo >/dev/null 2>&1; then
    SUDO="sudo"
  else
    err "Este script requer privilegios de administrador (root) ou 'sudo'."
  fi
fi

TARGET_USER="${SUDO_USER:-$(whoami)}"

# ------------------------------------------------------------------------------
# 2. Tratamento de Proxy de Rede (Comum em servidores corporativos / CEFET)
# ------------------------------------------------------------------------------
NO_PROXY_PADRAO="localhost,127.0.0.1,::1,snt-network,api,simulador,peer0.org1.example.com,peer0.org2.example.com,peer0.org3.example.com,orderer.example.com"

if [ -n "${HTTP_PROXY:-}" ] || [ -n "${http_proxy:-}" ] || [ -n "${HTTPS_PROXY:-}" ] || [ -n "${https_proxy:-}" ]; then
  warn "Proxy detectado nas variaveis de ambiente."
  export NO_PROXY="${NO_PROXY:-$NO_PROXY_PADRAO}"
  export no_proxy="${no_proxy:-$NO_PROXY_PADRAO}"
  ok "NO_PROXY configurado para ignorar comunicacao local e de rede docker."

  USER_HOME=$(eval echo "~$TARGET_USER")
  if [ -f "$USER_HOME/.bashrc" ] && ! grep -q "NO_PROXY" "$USER_HOME/.bashrc"; then
    echo "export NO_PROXY=\"$NO_PROXY_PADRAO\"" >> "$USER_HOME/.bashrc"
    echo "export no_proxy=\"$NO_PROXY_PADRAO\"" >> "$USER_HOME/.bashrc"
    info "Adicionado NO_PROXY permanente em $USER_HOME/.bashrc"
  fi
fi

# ------------------------------------------------------------------------------
# 3. Dependencias basicas do sistema operacional (Debian/Ubuntu)
# ------------------------------------------------------------------------------
if [ -f /etc/debian_version ]; then
  info "Atualizando repositorios e instalando pacotes basicos (curl, git, jq, etc.)..."
  $SUDO apt-get update -qq
  $SUDO apt-get install -y -qq \
    curl \
    git \
    jq \
    ca-certificates \
    gnupg \
    lsb-release \
    build-essential
  ok "Pacotes basicos do sistema instalados com sucesso."
else
  warn "Sistema operacional nao e Debian/Ubuntu. Pulando instalacao via apt."
fi

# ------------------------------------------------------------------------------
# 4. Instalacao do Docker e Docker Compose Plugin
# ------------------------------------------------------------------------------
if command -v docker >/dev/null 2>&1 && docker compose version >/dev/null 2>&1; then
  ok "Docker e Docker Compose plugin ja estao instalados."
else
  info "Instalando Docker Engine e Docker Compose plugin oficial..."
  $SUDO install -m 0755 -d /etc/apt/keyrings
  curl -fsSL "https://download.docker.com/linux/$(. /etc/os-release && echo "$ID")/gpg" | \
    $SUDO gpg --dearmor --yes -o /etc/apt/keyrings/docker.gpg
  $SUDO chmod a+r /etc/apt/keyrings/docker.gpg

  ARCH=$(dpkg --print-architecture)
  OS_ID=$(. /etc/os-release && echo "$ID")
  CODENAME=$(lsb_release -cs)

  echo "deb [arch=${ARCH} signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/${OS_ID} ${CODENAME} stable" | \
    $SUDO tee /etc/apt/sources.list.d/docker.list > /dev/null

  $SUDO apt-get update -qq
  $SUDO apt-get install -y -qq docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
  ok "Docker instalado com sucesso."
fi

# Garantir que o servico do Docker esta ativo
if command -v systemctl >/dev/null 2>&1; then
  $SUDO systemctl enable --now docker >/dev/null 2>&1 || true
fi

# Garantir permissao do usuario no grupo docker
GRUPO_MODIFICADO=false
if ! id -nG "$TARGET_USER" | grep -qw "docker"; then
  info "Adicionando usuario '$TARGET_USER' ao grupo docker..."
  $SUDO usermod -aG docker "$TARGET_USER"
  GRUPO_MODIFICADO=true
  ok "Usuario adicionado ao grupo docker."
fi

# ------------------------------------------------------------------------------
# 5. Instalacao do Node.js 20 LTS (para testes ou execucao local direta)
# ------------------------------------------------------------------------------
NODE_ATUAL=""
if command -v node >/dev/null 2>&1; then
  NODE_ATUAL=$(node -v | tr -d 'v' | cut -d'.' -f1)
fi

if [ -n "$NODE_ATUAL" ] && [ "$NODE_ATUAL" -ge 20 ]; then
  ok "Node.js $(node -v) ja instalado e compativel."
else
  info "Instalando Node.js 20 LTS via NodeSource..."
  curl -fsSL https://deb.nodesource.com/setup_20.x | $SUDO -E bash - >/dev/null 2>&1
  $SUDO apt-get install -y -qq nodejs
  ok "Node.js $(node -v) e npm $(npm -v) instalados."
fi

# ------------------------------------------------------------------------------
# 6. Configuracao de variaveis de ambiente (.env)
# ------------------------------------------------------------------------------
info "Configurando arquivos de ambiente (.env)..."

if [ ! -f "api/.env" ] && [ -f "api/.env.exemplo" ]; then
  cp api/.env.exemplo api/.env
  ok "Criado api/.env a partir de api/.env.exemplo"
else
  ok "Arquivo api/.env ja existente."
fi

if [ ! -f "simulador/.env" ] && [ -f "simulador/.env.exemplo" ]; then
  cp simulador/.env.exemplo simulador/.env
  ok "Criado simulador/.env a partir de simulador/.env.exemplo"
else
  ok "Arquivo simulador/.env ja existente."
fi

# ------------------------------------------------------------------------------
# 7. (Opcional) Instalacao do Hyperledger Fabric 2.5 LTS (via rede/)
# ------------------------------------------------------------------------------
if [ "$INSTALAR_FABRIC" = true ]; then
  if [ -f "$SCRIPT_DIR/rede/cefet/1-preparar-maquina.sh" ]; then
    info "Executando rede/cefet/1-preparar-maquina.sh (programas e imagens do Fabric)..."
    if bash "$SCRIPT_DIR/rede/cefet/1-preparar-maquina.sh"; then
      ok "Programas e imagens do Fabric prontos."
    else
      warn "rede/cefet/1-preparar-maquina.sh falhou. Se o usuario acabou de entrar no grupo docker, entre de novo no terminal e rode o script outra vez."
    fi
  else
    warn "Script rede/cefet/1-preparar-maquina.sh nao encontrado. Consulte rede/README.md."
  fi
fi

# ------------------------------------------------------------------------------
# 8. Build dos Contêineres da Aplicação (API REST, Simulador e Portal)
# ------------------------------------------------------------------------------
info "Construindo imagens Docker da aplicacao..."

# Se o grupo acabou de ser adicionado, usa sudo ou tenta direto
DOCKER_CMD="docker"
if [ "$GRUPO_MODIFICADO" = true ] && [ "$(id -u)" -ne 0 ]; then
  DOCKER_CMD="$SUDO docker"
fi

$DOCKER_CMD compose build
ok "Build das imagens Docker concluido com sucesso."

# ------------------------------------------------------------------------------
# 9. Inicialização Opcional (--start)
# ------------------------------------------------------------------------------
if [ "$SUBIR_SERVICOS" = true ]; then
  info "Iniciando a API e o Portal..."
  $DOCKER_CMD compose up -d api
  ok "Servicos iniciados em segundo plano."

  info "Aguardando inicializacao da API..."
  for i in {1..15}; do
    if curl -s http://localhost:3000/health >/dev/null 2>&1; then
      ok "API respondendo normalmente na porta 3000!"
      break
    fi
    sleep 1
  done
fi

# ------------------------------------------------------------------------------
# 10. Resumo e Próximos Passos
# ------------------------------------------------------------------------------
echo ""
echo "======================================================================"
echo -e "${GREEN}  Ambiente configurado com sucesso!${NC}"
echo "======================================================================"
echo ""
if [ "$GRUPO_MODIFICADO" = true ]; then
  echo -e "${YELLOW}NOTA IMPORTANTE:${NC} Para rodar docker sem 'sudo' nesta sessao do terminal, execute:"
  echo -e "  ${BLUE}newgrp docker${NC}"
  echo ""
fi

echo "Comandos uteis:"
echo "  - Subir a API e o Portal web:   docker compose up -d api"
echo "  - Rodar o Simulador (100 evts): docker compose run --rm simulador"
echo "  - Ver logs em tempo real:       docker compose logs -f api"
echo "  - Parar os servicos:            docker compose down"
echo ""
echo "Acessos locais/servidor:"
echo "  - Portal Web:                   http://localhost:3000/"
echo "  - Swagger UI (API Docs):        http://localhost:3000/api-docs"
echo "  - Health Check:                 http://localhost:3000/health"
echo "======================================================================"
