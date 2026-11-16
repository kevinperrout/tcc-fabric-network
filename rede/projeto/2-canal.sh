#!/usr/bin/env bash
# Camada 3, parte 2: o canal do projeto.
# Grava o configtx.yaml, gera o bloco 0 do canal e ativa o canal no orderer do CEFET.
# Se o canal já existe, não muda nada (só busca o bloco 0 no orderer, se ele faltar).
# Uso: rede/projeto/2-canal.sh <projeto>      (ex.: lista-espera)
source "$(dirname "$0")/../funcoes.sh"
carregar_cefet

echo "== Projeto: canal"
carregar_projeto "${1:-}"
CONFIGTX="$P/configtx/configtx.yaml"
BLOCO="$P/canal/$CANAL.block"

passo 1/4 "conferir o orderer do CEFET e as organizações do projeto"
curl -s "http://localhost:$ORDERER_PORTA_OPS/healthz" | contem '"status":"OK"' \
  || falhar "o orderer do CEFET não está no ar. Rode antes: rede/cefet/3-subir-orderer.sh"
for linha in "${ORGANIZACOES[@]}"; do
  ler_org "$linha"
  [ -f "$P/organizacoes/$ORG/msp/config.yaml" ] || falhar "falta o MSP da $ORG. Rode antes: rede/projeto/1-organizacoes.sh $PROJETO"
done
ok "orderer no ar e MSPs das organizações prontos"
mkdir -p "$P/configtx" "$P/canal"
CANAL_ATIVO=nao
if osnadmin_cefet channel list --channelID "$CANAL" 2>/dev/null | contem "Status: 200"; then
  CANAL_ATIVO=sim
fi

# Canal que já existe: o bloco 0 dele é o que está no orderer. Ele não é gerado
# de novo (um bloco novo seria diferente, e os peers não conseguiriam entrar com ele).
# Organizações que entram ou saem depois: adicionar-organizacao.sh e remover-organizacao.sh.
if [ "$CANAL_ATIVO" = "sim" ]; then
  passo 2/4 "configtx.yaml do canal $CANAL"
  ok "o canal já existe; o configtx.yaml e o bloco 0 não são gerados de novo"
  passo 3/4 "bloco 0 do canal"
  if [ -s "$BLOCO" ]; then
    ok "bloco 0 em $BLOCO"
  else
    buscar_bloco oldest "$BLOCO"
    ok "bloco 0 buscado no orderer e gravado em $BLOCO"
  fi
  passo 4/4 "ativar o canal no orderer do CEFET"
  ok "o orderer já atende o canal $CANAL"
  osnadmin_cefet channel list
  echo
  echo "Canal $CANAL ativo no orderer. Próximo: rede/projeto/3-peers.sh $PROJETO"
  exit 0
fi

passo 2/4 "configtx.yaml do canal $CANAL"
{
  cat <<FIM
# Configuração do canal $CANAL. O configtxgen lê este arquivo e gera o bloco 0 do canal.

Organizations:
  # Organização de infraestrutura: dona do orderer comum a todos os projetos.
  - &Cefet
    Name: CefetMSP
    ID: CefetMSP
    MSPDir: $CEFET_ORG/msp
    Policies:
      Readers:
        Type: Signature
        Rule: "OR('CefetMSP.member')"
      Writers:
        Type: Signature
        Rule: "OR('CefetMSP.member')"
      Admins:
        Type: Signature
        Rule: "OR('CefetMSP.admin')"
    OrdererEndpoints:
      - orderer.cefet:$ORDERER_PORTA

FIM
  # O trecho de cada organização vem da função configtx_org, em rede/funcoes.sh
  for linha in "${ORGANIZACOES[@]}"; do
    ler_org "$linha"
    configtx_org
  done
  cat <<FIM
Capabilities:
  Channel: &ChannelCapabilities
    V2_0: true
  Orderer: &OrdererCapabilities
    V2_0: true
  Application: &ApplicationCapabilities
    V2_5: true

Application: &ApplicationDefaults
  Organizations:
  Policies:
    Readers:
      Type: ImplicitMeta
      Rule: "ANY Readers"
    Writers:
      Type: ImplicitMeta
      Rule: "ANY Writers"
    Admins:
      Type: ImplicitMeta
      Rule: "MAJORITY Admins"
    LifecycleEndorsement:
      Type: ImplicitMeta
      Rule: "MAJORITY Endorsement"
    Endorsement:
      Type: ImplicitMeta
      Rule: "MAJORITY Endorsement"
  Capabilities:
    <<: *ApplicationCapabilities

Orderer: &OrdererDefaults
  OrdererType: etcdraft
  EtcdRaft:
    Consenters:
      - Host: orderer.cefet
        Port: $ORDERER_PORTA
        ClientTLSCert: $CEFET_ORG/orderers/orderer.cefet/tls/server.crt
        ServerTLSCert: $CEFET_ORG/orderers/orderer.cefet/tls/server.crt
  BatchTimeout: ${LOTE_TEMPO:-2s}
  BatchSize:
    MaxMessageCount: ${LOTE_MAX_TRANSACOES:-10}
    AbsoluteMaxBytes: 99 MB
    PreferredMaxBytes: 512 KB
  Organizations:
  Policies:
    Readers:
      Type: ImplicitMeta
      Rule: "ANY Readers"
    Writers:
      Type: ImplicitMeta
      Rule: "ANY Writers"
    Admins:
      Type: ImplicitMeta
      Rule: "MAJORITY Admins"
    BlockValidation:
      Type: ImplicitMeta
      Rule: "ANY Writers"

Channel: &ChannelDefaults
  Policies:
    Readers:
      Type: ImplicitMeta
      Rule: "ANY Readers"
    Writers:
      Type: ImplicitMeta
      Rule: "ANY Writers"
    Admins:
      Type: ImplicitMeta
      Rule: "MAJORITY Admins"
  Capabilities:
    <<: *ChannelCapabilities

Profiles:
  Canal:
    <<: *ChannelDefaults
    Orderer:
      <<: *OrdererDefaults
      Organizations:
        - *Cefet
      Capabilities: *OrdererCapabilities
    Application:
      <<: *ApplicationDefaults
      Organizations:
FIM
  for linha in "${ORGANIZACOES[@]}"; do
    ler_org "$linha"
    echo "        - *$MSP"
  done
  echo "      Capabilities: *ApplicationCapabilities"
} > "$CONFIGTX"
arquivo_gerado "$CONFIGTX"

passo 3/4 "bloco 0 do canal"
rodar configtxgen -configPath "$P/configtx" -profile Canal -outputBlock "$BLOCO" -channelID "$CANAL" 2>&1 | grep -E "Writing|Error|error" || true
[ -s "$BLOCO" ] || falhar "o configtxgen não gerou o bloco $BLOCO"
ok "bloco 0 em $BLOCO"

passo 4/4 "ativar o canal no orderer do CEFET"
# Se um canal com este nome já existiu e foi removido sem o rede/projeto/remover.sh,
# sobra o registro do Raft dele no orderer; ele é apagado antes (veja o remover.sh).
if docker volume inspect rede-cefet_orderer.cefet > /dev/null 2>&1; then
  rodar docker run --rm -v rede-cefet_orderer.cefet:/dados "$NODE_IMAGEM" \
    rm -rf "/dados/etcdraft/wal/$CANAL" "/dados/etcdraft/snapshot/$CANAL"
fi
osnadmin_cefet channel join --channelID "$CANAL" --config-block "$BLOCO"
osnadmin_cefet channel list

echo
echo "Canal $CANAL ativo no orderer. Próximo: rede/projeto/3-peers.sh $PROJETO"
