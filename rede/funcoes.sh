# Funções usadas por todos os scripts da pasta rede/.
# Os scripts carregam este arquivo com "source"; ele não é executado sozinho.

set -euo pipefail

# Canal 3 = a saída de erros original. O rodar() mostra os comandos por ele,
# para que não se misturem com a saída que o script filtra.
exec 3>&2

# Pasta rede/ (onde este arquivo está) e raiz do repositório
REDE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_DIR="$(cd "$REDE_DIR/.." && pwd)"

# -----------------------------------------------------------------------------
# Mensagens
# -----------------------------------------------------------------------------

passo()  { echo; echo "== Passo $1: $2"; }
# Como "grep -q", mas lê a entrada até o fim (com pipefail, o "grep -q" pode
# interromper o comando anterior e fazer o teste falhar sem motivo).
contem() { grep "$@" > /dev/null; }
ok()     { echo "   ok: $*"; }
aviso()  { echo "   aviso: $*" >&2; }
falhar() { echo; echo "ERRO: $*" >&2; exit 1; }

# Roda um comando. Com MOSTRAR_COMANDOS=1, mostra o comando antes, com as
# variáveis já trocadas pelos valores (as senhas aparecem como ***).
rodar() {
  if [ "${MOSTRAR_COMANDOS:-0}" = "1" ]; then
    local a anterior="" texto
    printf '\n   $' >&3
    for a in "$@"; do
      texto=$a
      if [ "$anterior" = "--id.secret" ]; then
        texto='***'
      fi
      texto=$(printf '%s' "$texto" | sed -E 's#(://[^:/@]+):[^@]+@#\1:***@#')
      if [[ -n "$texto" && ! "$texto" =~ [^A-Za-z0-9_./:=@,+%*-] ]]; then
        printf ' %s' "$texto" >&3
      elif [[ "$texto" == *"'"* && ! "$texto" =~ [\"\$\`\\] ]]; then
        printf ' "%s"' "$texto" >&3
      else
        printf " '%s'" "${texto//\'/\'\\\'\'}" >&3
      fi
      anterior=$a
    done
    printf '\n' >&3
  fi
  "$@"
}

# Avisa que um arquivo foi gravado (com MOSTRAR_COMANDOS=1, diz como ver o conteúdo).
arquivo_gerado() {
  ok "arquivo gravado: $1"
  if [ "${MOSTRAR_COMANDOS:-0}" = "1" ]; then
    echo "      (para ver o conteúdo: cat $1)"
  fi
}

# -----------------------------------------------------------------------------
# Configurações
# -----------------------------------------------------------------------------

# Configuração da rede do CEFET e senhas.
# Uso: carregar_cefet            (lê também o rede/segredos.env)
#      carregar_cefet sem_senhas (só a configuração; usado por quem não precisa de senha)
carregar_cefet() {
  # shellcheck source=cefet/cefet.conf
  source "$REDE_DIR/cefet/cefet.conf"
  local segredos="$REDE_DIR/segredos.env"
  if [ "${1:-}" = "sem_senhas" ]; then
    :
  elif [ ! -f "$segredos" ]; then
    falhar "falta o arquivo de senhas $segredos.
       Copie o modelo e troque as senhas:
       cp $REDE_DIR/segredos.env.exemplo $segredos"
  else
    # shellcheck source=/dev/null
    source "$segredos"
  fi
  export PATH="$FABRIC_DIR/bin:$PATH"
  export FABRIC_CFG_PATH="$FABRIC_DIR/config"
  # Atalhos para as pastas e certificados do CEFET
  CEFET_ORG="$PASTA_CEFET/organizacoes/cefet"
  ORDERER_CA="$CEFET_ORG/orderers/orderer.cefet/tls/ca.crt"
  ADMIN_CEFET="$CEFET_ORG/usuarios/Admin@cefet"
}

# Configuração de um projeto. Aceita o nome (lista-espera) ou o caminho do .conf.
# Depois de chamar, CONF tem o caminho do .conf e P a pasta de trabalho do projeto.
carregar_projeto() {
  local conf=${1:-}
  [ -n "$conf" ] || falhar "informe o projeto. Exemplo: $0 lista-espera"
  [ -f "$conf" ] || conf="$REDE_DIR/listagem-projetos/$conf.conf"
  [ -f "$conf" ] || falhar "configuração do projeto não encontrada: $1 (procurei $conf)"
  CONF=$(cd "$(dirname "$conf")" && pwd)/$(basename "$conf")
  # shellcheck source=/dev/null
  source "$CONF"
  P="$PASTA_PROJETOS/$PROJETO"
  ok "projeto $PROJETO (canal $CANAL), pasta $P"
}

# Procura uma organização na lista ORGANIZACOES do projeto e lê a linha dela (como o ler_org).
# Depois de chamar, LINHA_ORG tem a linha inteira.
# Uso: achar_org nome
achar_org() {
  local nome=$1 linha
  [ -n "$nome" ] || falhar "informe a organização. Exemplo: $0 $PROJETO ${ORGANIZACOES[0]%%|*}"
  for linha in "${ORGANIZACOES[@]}"; do
    ler_org "$linha"
    if [ "$ORG" = "$nome" ]; then
      LINHA_ORG=$linha
      return
    fi
  done
  falhar "a organização '$nome' não está em ORGANIZACOES no arquivo $CONF"
}

# Lê uma linha da lista ORGANIZACOES (campos separados por "|").
# Depois de chamar, ficam prontas as variáveis ORG, MSP, CA_PORTA, CA_OPS,
# PEER_PORTA, PEER_OPS, COUCH_PORTA (vazia = LevelDB), ESTADO, CIDADE e NOME_ORG.
ler_org() {
  IFS='|' read -r ORG MSP CA_PORTA CA_OPS PEER_PORTA PEER_OPS COUCH_PORTA ESTADO CIDADE NOME_ORG <<< "$1"
}

# -----------------------------------------------------------------------------
# Máquina e serviços
# -----------------------------------------------------------------------------

# Garante que os nomes apontem para o IP informado, no /etc/hosts.
# Uso: garantir_nomes ip nome1 nome2 ...
garantir_nomes() {
  local ip=$1 n atual faltam=()
  shift
  for n in "$@"; do
    atual=$(getent hosts "$n" | awk '{print $1; exit}' || true)
    if [ -z "$atual" ]; then
      faltam+=("$n")
    elif [ "$atual" != "$ip" ]; then
      aviso "$n aponta para $atual, e não para $ip. Confira o /etc/hosts."
    fi
  done
  if [ ${#faltam[@]} -eq 0 ]; then
    ok "nomes já estão no /etc/hosts: $*"
    return
  fi
  local linha="$ip ${faltam[*]}"
  if [ "$(id -u)" = "0" ]; then
    echo "$linha" >> /etc/hosts
  else
    echo "$linha" | sudo tee -a /etc/hosts > /dev/null
  fi
  ok "acrescentado ao /etc/hosts: $linha"
}

# Espera um serviço responder OK na porta de operações (/healthz).
# Uso: esperar_saude nome porta
esperar_saude() {
  local nome=$1 porta=$2 i resposta
  for i in $(seq 1 60); do
    resposta=$(curl -s "http://localhost:$porta/healthz" 2>/dev/null || true)
    if [[ $resposta == *'"status":"OK"'* ]]; then
      ok "$nome no ar (healthz na porta $porta)"
      return
    fi
    sleep 2
  done
  falhar "$nome não respondeu em http://localhost:$porta/healthz. Veja o log: docker logs $nome"
}

# Apaga uma pasta criada pelos scripts. Alguns arquivos são criados pelos
# contêineres como root, por isso pode ser preciso o sudo.
apagar_pasta() {
  local pasta=$1
  [ -d "$pasta" ] || return 0
  if [ "$(id -u)" = "0" ]; then
    rm -rf "$pasta"
  else
    sudo rm -rf "$pasta"
  fi
  ok "pasta apagada: $pasta"
}

# -----------------------------------------------------------------------------
# Docker Compose do projeto
# -----------------------------------------------------------------------------

# Grava o arquivo do Docker Compose do projeto: CA, banco (se houver) e peer de cada
# organização da lista ORGANIZACOES. Usado pelo 1-organizacoes.sh e pelo
# remover-organizacao.sh (que grava o arquivo de novo, sem a organização que saiu).
# Uso: gravar_compose_projeto arquivo
gravar_compose_projeto() {
  local destino=$1 linha
  local ORG MSP CA_PORTA CA_OPS PEER_PORTA PEER_OPS COUCH_PORTA ESTADO CIDADE NOME_ORG
  mkdir -p "$(dirname "$destino")"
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
  } > "$destino"
}

# -----------------------------------------------------------------------------
# Autoridade certificadora (Fabric CA)
# -----------------------------------------------------------------------------

# Grava a configuração de uma CA.
# Uso: configurar_ca pasta_da_ca org porta porta_ops "estado" "cidade" "organização" "OU"
configurar_ca() {
  local pasta=$1 org=$2 porta=$3 ops=$4 estado=$5 cidade=$6 nome=$7 ou=$8
  mkdir -p "$pasta"
  cat > "$pasta/fabric-ca-server-config.yaml" <<FIM
# CA da organização $nome: emite os certificados das identidades da organização.
version: $CA_VERSAO
port: $porta

tls:
  enabled: true

ca:
  name: ca-$org

# Conta que pode cadastrar identidades. Criada na primeira partida da CA.
registry:
  maxenrollments: -1
  identities:
    - name: registrador
      pass: $REGISTRADOR_SENHA
      type: client
      affiliation: ""
      attrs:
        hf.Registrar.Roles: "*"
        hf.Registrar.DelegateRoles: "*"
        hf.Revoker: true
        hf.IntermediateCA: true
        hf.GenCRL: true
        hf.Registrar.Attributes: "*"
        hf.AffiliationMgr: true

db:
  type: sqlite3
  datasource: fabric-ca-server.db

affiliations: {}

# Perfis de assinatura: o padrão (identidade) e o "tls" (certificados TLS).
signing:
  default:
    usage:
      - digital signature
    expiry: 8760h
  profiles:
    tls:
      usage:
        - signing
        - key encipherment
        - server auth
        - client auth
        - key agreement
      expiry: 8760h

# Dados do certificado raiz da CA.
csr:
  cn: ca.$org
  keyrequest:
    algo: ecdsa
    size: 256
  names:
    - C: BR
      ST: $estado
      L: $cidade
      O: $nome
      OU: $ou
  hosts:
    - ca.$org
    - localhost
  ca:
    expiry: 131400h
    pathlength: 1

operations:
  listenAddress: 0.0.0.0:$ops
FIM
  arquivo_gerado "$pasta/fabric-ca-server-config.yaml"
}

# Matricula o registrador da CA de uma organização e monta o MSP da organização
# (cacerts, tlscacerts e config.yaml com as NodeOUs).
# Uso: preparar_msp_org pasta_da_org org porta
preparar_msp_org() {
  local O=$1 org=$2 porta=$3
  local raiz="ca-$org-$porta-ca-$org.pem"
  export FABRIC_CA_CLIENT_HOME="$O/registrador"
  if [ ! -f "$O/registrador/msp/signcerts/cert.pem" ]; then
    rodar fabric-ca-client enroll -u "https://registrador:$REGISTRADOR_SENHA@ca.$org:$porta" \
      --caname "ca-$org" --tls.certfiles "$O/ca/ca-cert.pem" --loglevel warning
  fi
  ok "registrador da ca-$org matriculado"
  mkdir -p "$O/msp/cacerts" "$O/msp/tlscacerts"
  cp "$O/registrador/msp/cacerts/$raiz" "$O/msp/cacerts/"
  cp "$O/registrador/msp/cacerts/$raiz" "$O/msp/tlscacerts/"
  cat > "$O/msp/config.yaml" <<FIM
NodeOUs:
  Enable: true
  ClientOUIdentifier:
    Certificate: cacerts/$raiz
    OrganizationalUnitIdentifier: client
  PeerOUIdentifier:
    Certificate: cacerts/$raiz
    OrganizationalUnitIdentifier: peer
  AdminOUIdentifier:
    Certificate: cacerts/$raiz
    OrganizationalUnitIdentifier: admin
  OrdererOUIdentifier:
    Certificate: cacerts/$raiz
    OrganizationalUnitIdentifier: orderer
FIM
  ok "MSP da organização em $O/msp"
}

# Cadastra uma identidade na CA (se ainda não estiver cadastrada).
# Uso: cadastrar pasta_da_org org nome tipo
cadastrar() {
  local O=$1 org=$2 nome=$3 tipo=$4
  export FABRIC_CA_CLIENT_HOME="$O/registrador"
  if fabric-ca-client identity list --id "$nome" --caname "ca-$org" \
       --tls.certfiles "$O/ca/ca-cert.pem" > /dev/null 2>&1; then
    ok "$nome já estava cadastrado"
    return
  fi
  rodar fabric-ca-client register --id.name "$nome" --id.secret "$IDENTIDADES_SENHA" --id.type "$tipo" \
    --caname "ca-$org" --tls.certfiles "$O/ca/ca-cert.pem" --loglevel warning > /dev/null
  ok "$nome cadastrado ($tipo)"
}

# Matricula uma identidade: certificado de identidade (MSP) e, se pedido, de TLS.
# Uso: matricular pasta_da_org org porta nome destino "C=..,ST=..,L=..,O=.." [tls_servidor|tls_cliente]
matricular() {
  local O=$1 org=$2 porta=$3 nome=$4 destino=$5 nomes=$6 tls=${7:-}
  local url="https://$nome:$IDENTIDADES_SENHA@ca.$org:$porta"
  local opc=(--caname "ca-$org" --tls.certfiles "$O/ca/ca-cert.pem" --csr.names "$nomes" --loglevel warning)
  if [ -f "$destino/msp/signcerts/cert.pem" ]; then
    ok "$nome já estava matriculado em $destino"
    return
  fi
  rodar fabric-ca-client enroll -u "$url" -M "$destino/msp" "${opc[@]}"
  cp "$O/msp/config.yaml" "$destino/msp/"
  case $tls in
    tls_servidor)
      rodar fabric-ca-client enroll -u "$url" -M "$destino/tls" --enrollment.profile tls \
        --csr.hosts "$nome,localhost" "${opc[@]}"
      cp "$destino"/tls/tlscacerts/* "$destino/tls/ca.crt"
      cp "$destino"/tls/signcerts/* "$destino/tls/server.crt"
      cp "$destino"/tls/keystore/* "$destino/tls/server.key"
      ;;
    tls_cliente)
      rodar fabric-ca-client enroll -u "$url" -M "$destino/tls" --enrollment.profile tls "${opc[@]}"
      cp "$destino"/tls/tlscacerts/* "$destino/tls/ca.crt"
      cp "$destino"/tls/signcerts/* "$destino/tls/client.crt"
      cp "$destino"/tls/keystore/* "$destino/tls/client.key"
      ;;
  esac
  ok "$nome matriculado em $destino"
}

# -----------------------------------------------------------------------------
# Comando peer
# -----------------------------------------------------------------------------

# Age em nome de uma identidade de uma organização do projeto, no comando peer.
# Uso: usar_identidade org msp porta_do_peer [Admin|User1]   (padrão: Admin)
usar_identidade() {
  local org=$1 msp=$2 porta=$3 quem=${4:-Admin}
  export CORE_PEER_TLS_ENABLED=true
  export CORE_PEER_LOCALMSPID=$msp
  export CORE_PEER_ADDRESS=peer0.$org:$porta
  export CORE_PEER_MSPCONFIGPATH=$P/organizacoes/$org/usuarios/$quem@$org/msp
  export CORE_PEER_TLS_ROOTCERT_FILE=$P/organizacoes/$org/peers/peer0.$org/tls/ca.crt
}

# Espera o peer aceitar conexões na porta dele, com a identidade do usar_identidade.
# O /healthz responde antes disso: com CouchDB, o peer só abre a porta depois de
# conseguir falar com o banco, e um CouchDB que acabou de ligar demora alguns segundos.
# Uso: esperar_peer nome
esperar_peer() {
  local nome=$1 i
  for i in $(seq 1 60); do
    if peer channel list > /dev/null 2>&1; then
      return
    fi
    sleep 2
  done
  falhar "o $nome não aceitou conexão em $CORE_PEER_ADDRESS. Veja o log: docker logs $nome"
}

# O peer 2.5.16 monta a imagem do chaincode sem apagar os contêineres intermediários
# da montagem (dois por imagem, dos passos LABEL e ENV do Dockerfile). Eles ficam
# parados, com status "Created", e com nomes aleatórios. Esta função apaga esses restos.
limpar_sobras_montagem() {
  local sobras
  sobras=$(docker ps -aq --filter status=created \
    --filter "ancestor=hyperledger/fabric-nodeenv:$NODEENV_VERSAO" 2>/dev/null || true)
  if [ -n "$sobras" ]; then
    rodar docker rm $sobras > /dev/null
    ok "apagados $(echo "$sobras" | wc -l) contêineres que sobraram da montagem das imagens do chaincode"
  fi
}

# Opções do osnadmin com o certificado do administrador do CEFET
osnadmin_cefet() {
  rodar osnadmin "$@" -o "orderer.cefet:$ORDERER_PORTA_ADMIN" --ca-file "$ADMIN_CEFET/tls/ca.crt" \
    --client-cert "$ADMIN_CEFET/tls/client.crt" --client-key "$ADMIN_CEFET/tls/client.key"
}

# Age como o administrador do CEFET no comando peer, só para buscar blocos no orderer.
# O CEFET é a organização do orderer e por isso pode ler os blocos de todos os canais
# (o orderer já guarda todos eles); ele não participa das decisões dos canais.
usar_admin_cefet() {
  export CORE_PEER_TLS_ENABLED=true
  export CORE_PEER_LOCALMSPID=CefetMSP
  export CORE_PEER_MSPCONFIGPATH=$ADMIN_CEFET/msp
  unset CORE_PEER_ADDRESS CORE_PEER_TLS_ROOTCERT_FILE
}

# Busca um bloco do canal do projeto no orderer.
# Uso: buscar_bloco config|oldest|newest arquivo
#   config = bloco com a configuração atual; oldest = bloco 0
buscar_bloco() {
  local qual=$1 destino=$2
  usar_admin_cefet
  rm -f "$destino"
  rodar peer channel fetch "$qual" "$destino" -c "$CANAL" -o "orderer.cefet:$ORDERER_PORTA" \
    --tls --cafile "$ORDERER_CA" 2>&1 | grep -E "Error" || true
  [ -s "$destino" ] || falhar "não foi possível buscar o bloco ($qual) do canal $CANAL no orderer"
}

# Grava em JSON a configuração atual do canal do projeto (organizações, regras, orderer).
# Com o segundo arquivo, grava também o bloco inteiro em JSON (com as assinaturas da última mudança).
# Uso: buscar_config_canal config.json [bloco.json]
buscar_config_canal() {
  local destino=$1 bloco_json=${2:-} bloco
  bloco=$(mktemp)
  buscar_bloco config "$bloco"
  configtxlator proto_decode --input "$bloco" --type common.Block --output "$bloco.json"
  jq '.data.data[0].payload.data.config' "$bloco.json" > "$destino"
  [ -z "$bloco_json" ] || cp "$bloco.json" "$bloco_json"
  rm -f "$bloco" "$bloco.json"
}

# Mostra o número de um bloco de configuração (JSON) e os MSPs dos administradores
# que assinaram a mudança gravada nele.
# Uso: assinaturas_do_bloco bloco.json
assinaturas_do_bloco() {
  jq -r '"bloco \(.header.number), assinado pelos administradores de: "
    + ([.data.data[0].payload.data.last_update.payload.data.signatures[].signature_header.creator.mspid] | join(" "))' "$1"
}

# Mostra os MSPs das organizações do projeto que estão na configuração do canal.
# Uso: orgs_no_canal config.json
orgs_no_canal() {
  jq -r '.channel_group.groups.Application.groups | keys[]' "$1"
}

# Pede ao orderer a mudança da configuração do canal, de config-antes.json para
# config-depois.json (os dois na pasta informada).
# A regra do canal (Admins = MAJORITY Admins) pede a assinatura dos administradores
# da maioria das organizações que estão no canal agora: 2 de 2, 2 de 3, 3 de 4...
# Assinam as organizações do .conf que estão no canal, na ordem do .conf; a organização
# informada em "por_ultimo" (a que vai sair) só assina se faltar assinatura.
# Os arquivos da mudança ficam na pasta, como registro (mudanca.json mostra o que mudou).
# Uso: atualizar_canal pasta [msp_por_ultimo]
atualizar_canal() {
  local D=$1 ultimo=${2:-} membros total precisa linha i quem
  # locais: o ler_org abaixo não muda a organização de quem chamou
  local ORG MSP CA_PORTA CA_OPS PEER_PORTA PEER_OPS COUCH_PORTA ESTADO CIDADE NOME_ORG
  local assinantes=() fim=()
  membros=$(orgs_no_canal "$D/config-antes.json")
  total=$(echo "$membros" | grep -c . || true)
  precisa=$(( total / 2 + 1 ))
  for linha in "${ORGANIZACOES[@]}"; do
    ler_org "$linha"
    echo "$membros" | contem -x "$MSP" || continue
    if [ "$MSP" = "$ultimo" ]; then
      fim=("$linha")
    else
      assinantes+=("$linha")
    fi
  done
  assinantes+=(${fim[@]+"${fim[@]}"})
  [ ${#assinantes[@]} -ge $precisa ] \
    || falhar "a mudança precisa de $precisa assinaturas, mas só ${#assinantes[@]} organizações do canal estão no $CONF"

  configtxlator proto_encode --input "$D/config-antes.json" --type common.Config --output "$D/config-antes.pb"
  configtxlator proto_encode --input "$D/config-depois.json" --type common.Config --output "$D/config-depois.pb"
  rodar configtxlator compute_update --channel_id "$CANAL" \
    --original "$D/config-antes.pb" --updated "$D/config-depois.pb" --output "$D/mudanca.pb"
  configtxlator proto_decode --input "$D/mudanca.pb" --type common.ConfigUpdate --output "$D/mudanca.json"
  # Envelope de atualização de configuração (tipo 2 = CONFIG_UPDATE)
  jq -n --arg canal "$CANAL" --slurpfile m "$D/mudanca.json" \
    '{payload: {header: {channel_header: {channel_id: $canal, type: 2}}, data: {config_update: $m[0]}}}' \
    > "$D/envelope.json"
  configtxlator proto_encode --input "$D/envelope.json" --type common.Envelope --output "$D/envelope.pb"
  rm -f "$D/config-antes.pb" "$D/config-depois.pb" "$D/mudanca.pb" "$D/envelope.json"
  ok "pedido de mudança em $D/envelope.pb"
  echo "      o canal tem $total organizações; a regra pede $precisa assinaturas de administradores"

  for i in $(seq 0 $((precisa - 1))); do
    ler_org "${assinantes[$i]}"
    usar_identidade "$ORG" "$MSP" "$PEER_PORTA"
    if [ "$i" -lt $((precisa - 1)) ]; then
      rodar peer channel signconfigtx -f "$D/envelope.pb" 2>&1 | grep -E "Error" || true
      ok "assinado pelo administrador da $MSP"
    else
      # O último administrador assina e envia ao orderer no mesmo comando
      quem=$MSP
      rodar peer channel update -f "$D/envelope.pb" -c "$CANAL" -o "orderer.cefet:$ORDERER_PORTA" \
        --tls --cafile "$ORDERER_CA" 2>&1 | grep -E "Successfully|Error" || true
      ok "assinado pelo administrador da $quem e enviado ao orderer"
    fi
  done
}

# Escreve o trecho de uma organização do projeto no configtx.yaml (usa ORG, MSP e
# PEER_PORTA, lidos pelo ler_org). As regras são as mesmas para as organizações que
# criam o canal e para as que entram depois (adicionar-organizacao.sh).
configtx_org() {
  cat <<FIM
  - &$MSP
    Name: $MSP
    ID: $MSP
    MSPDir: $P/organizacoes/$ORG/msp
    Policies:
      Readers:
        Type: Signature
        Rule: "OR('$MSP.admin', '$MSP.peer', '$MSP.client')"
      Writers:
        Type: Signature
        Rule: "OR('$MSP.admin', '$MSP.client')"
      Admins:
        Type: Signature
        Rule: "OR('$MSP.admin')"
      Endorsement:
        Type: Signature
        Rule: "OR('$MSP.peer')"
    AnchorPeers:
      - Host: peer0.$ORG
        Port: $PEER_PORTA

FIM
}
