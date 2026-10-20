#!/usr/bin/env bash
# Instala o chaincode "movimentacao" na rede do TCC e deixa ele valendo no canal.
#
# Para um chaincode funcionar, o Fabric exige 4 passos (o "ciclo de vida do chaincode"):
#   1. empacotar o código num arquivo .tar.gz
#   2. instalar o pacote no peer de cada organização (CET-RJ, CET-SP e SNT)
#   3. cada organização aprovar a mesma "definição" (nome, versão e política de endosso)
#   4. confirmar (commit) a definição no canal
# O network.sh da test-network só faz isso para a Org1 e a Org2. Como a nossa política
# exige o SNT (Org3), este script faz os passos para as três organizações.
#
# Pode ser rodado de novo depois de mudar o código: ele percebe que o pacote mudou,
# aumenta a "sequência" da definição e atualiza o chaincode. Se nada mudou, não faz nada.
#
# Precisa: rede no ar (bash network/subir-rede.sh) e Node.js com npm (para compilar).
# Uso: bash network/instalar-chaincode.sh

# Carrega as configurações (versões, canal, chaincode, política) e as funções auxiliares.
source "$(dirname "${BASH_SOURCE[0]}")/funcoes.sh"

echo "== Instalando o chaincode $NOME_CHAINCODE no canal $CANAL =="

# ---------------------------------------------------------------------------
# Passo 0: conferências antes de mexer em qualquer coisa
# ---------------------------------------------------------------------------
info "Passo 0/6: conferindo o que é preciso"
command -v npm >/dev/null 2>&1 || falhar "npm não encontrado. Instale o Node.js 18 ou mais novo."
[ -f "$PASTA_CHAINCODE/package.json" ] || falhar "Chaincode não encontrado em $PASTA_CHAINCODE."
docker info >/dev/null 2>&1 || falhar "Docker não respondeu. Confira se ele está ligado."
rede_no_ar || falhar "A rede não está no ar. Rode antes: bash network/subir-rede.sh"
conferir_dono_dos_conteineres || falhar "Nada foi alterado."

# Prepara o terminal para usar o programa "peer" (setGlobals 1, 2 ou 3 escolhe a organização)
carregar_variaveis_fabric
for org in 1 2 3; do
  [ -n "$(altura_do_canal $org)" ] || falhar "O peer da Org$org não respondeu no canal $CANAL. Suba a rede de novo."
done
iniciar_log "instalar-chaincode.sh"
ok "rede no ar e os três peers no canal $CANAL"

# Endereço do orderer e certificado TLS, usados em vários comandos abaixo
ORDERER=(-o localhost:7050 --ordererTLSHostnameOverride orderer.example.com --tls --cafile "$ORDERER_CA")

# ---------------------------------------------------------------------------
# Passo 1: compilar e testar o chaincode
#   npm ci        -> instala as bibliotecas nas versões exatas do package-lock.json
#   npm test      -> roda os testes; se algum falhar, não instalamos código com defeito
#   npm run build -> transforma o TypeScript em JavaScript (pasta dist), que é o que roda no peer
# ---------------------------------------------------------------------------
info "Passo 1/6: compilando e testando o chaincode"
(
  cd "$PASTA_CHAINCODE" &&
  npm ci >>"$ARQUIVO_LOG" 2>&1 &&
  npm test >>"$ARQUIVO_LOG" 2>&1 &&
  npm run build >>"$ARQUIVO_LOG" 2>&1
) || falhar "Falha ao compilar ou nos testes do chaincode."
ok "chaincode compilado e testes passando"

# ---------------------------------------------------------------------------
# Passo 2: empacotar
# O pacote fica fora do repositório. A pasta node_modules não entra no pacote:
# o próprio peer instala as bibliotecas quando monta o contêiner do chaincode.
# O "package ID" é o nome do pacote mais um resumo (hash) do conteúdo: se o código mudar,
# o package ID muda; se não mudar, ele continua igual.
# ---------------------------------------------------------------------------
info "Passo 2/6: empacotando"
PACOTE="$FABRIC_SAMPLES_DIR/$NOME_CHAINCODE.tar.gz"
peer lifecycle chaincode package "$PACOTE" --path "$PASTA_CHAINCODE" --lang node --label "$NOME_CHAINCODE" >>"$ARQUIVO_LOG" 2>&1 \
  || falhar "Não foi possível empacotar o chaincode."
PACKAGE_ID=$(peer lifecycle chaincode calculatepackageid "$PACOTE" 2>>"$ARQUIVO_LOG")
[ -n "$PACKAGE_ID" ] || falhar "Não foi possível calcular o package ID."
# A "versão" da definição é o começo do hash: assim dá para saber qual código está valendo
VERSAO_CC="${PACKAGE_ID#*:}"
VERSAO_CC="${VERSAO_CC:0:12}"
ok "pacote pronto ($PACKAGE_ID)"

# ---------------------------------------------------------------------------
# Passo 3: instalar o pacote nos três peers
# Na primeira vez o peer monta o contêiner do chaincode e baixa as bibliotecas da internet,
# por isso pode demorar alguns minutos.
# ---------------------------------------------------------------------------
info "Passo 3/6: instalando nos peers da CET-RJ, CET-SP e SNT (pode demorar alguns minutos)"
for org in 1 2 3; do
  setGlobals $org >/dev/null 2>&1
  if peer lifecycle chaincode queryinstalled --output json 2>>"$ARQUIVO_LOG" | grep -q "\"$PACKAGE_ID\""; then
    ok "Org$org: já estava instalado"
  else
    peer lifecycle chaincode install "$PACOTE" >>"$ARQUIVO_LOG" 2>&1 \
      || falhar "Falha ao instalar no peer da Org$org. Se o log falar de npm, o contêiner do chaincode precisa de acesso à internet."
    ok "Org$org: instalado"
  fi
done

# ---------------------------------------------------------------------------
# Passo 4: cada organização aprova a definição do chaincode
# A definição diz: nome, versão, sequência e a política de endosso.
# A "sequência" conta quantas vezes a definição já mudou no canal (1, 2, 3...).
# ---------------------------------------------------------------------------
info "Passo 4/6: aprovando a definição nas três organizações"
setGlobals 1 >/dev/null 2>&1
SEQUENCIA_ATUAL=$(peer lifecycle chaincode querycommitted --channelID "$CANAL" --name "$NOME_CHAINCODE" --output json 2>/dev/null | jq -r '.sequence // empty')

# Se já existe uma definição valendo e as três organizações aprovaram este mesmo pacote,
# não há nada para atualizar.
JA_ATUALIZADO=false
if [ -n "$SEQUENCIA_ATUAL" ]; then
  JA_ATUALIZADO=true
  for org in 1 2 3; do
    setGlobals $org >/dev/null 2>&1
    peer lifecycle chaincode queryapproved --channelID "$CANAL" --name "$NOME_CHAINCODE" --output json 2>/dev/null \
      | grep -q "\"$PACKAGE_ID\"" || JA_ATUALIZADO=false
  done
fi

if [ "$JA_ATUALIZADO" = true ]; then
  ok "o chaincode valendo no canal já é este pacote (sequência $SEQUENCIA_ATUAL); nada a aprovar"
  SEQUENCIA=$SEQUENCIA_ATUAL
else
  SEQUENCIA=$(( ${SEQUENCIA_ATUAL:-0} + 1 ))
  for org in 1 2 3; do
    setGlobals $org >/dev/null 2>&1
    peer lifecycle chaincode approveformyorg "${ORDERER[@]}" --channelID "$CANAL" --name "$NOME_CHAINCODE" \
      --version "$VERSAO_CC" --package-id "$PACKAGE_ID" --sequence "$SEQUENCIA" \
      --signature-policy "$POLITICA_ENDOSSO" >>"$ARQUIVO_LOG" 2>&1 \
      || falhar "A Org$org não conseguiu aprovar a definição."
    ok "Org$org aprovou (sequência $SEQUENCIA)"
  done

  # ---------------------------------------------------------------------------
  # Passo 5: confirmar (commit) a definição no canal
  # Primeiro conferimos se as três aprovações foram registradas (checkcommitreadiness).
  # O commit é enviado aos três peers e ao orderer; depois dele o chaincode passa a valer.
  # ---------------------------------------------------------------------------
  info "Passo 5/6: confirmando a definição no canal"
  PRONTO=false
  for tentativa in $(seq 1 10); do
    if peer lifecycle chaincode checkcommitreadiness --channelID "$CANAL" --name "$NOME_CHAINCODE" \
         --version "$VERSAO_CC" --sequence "$SEQUENCIA" --signature-policy "$POLITICA_ENDOSSO" --output json 2>>"$ARQUIVO_LOG" \
         | jq -e '.approvals.Org1MSP and .approvals.Org2MSP and .approvals.Org3MSP' >/dev/null 2>&1; then
      PRONTO=true
      break
    fi
    sleep 3   # as aprovações viram blocos; esperamos o orderer fechar os blocos
  done
  [ "$PRONTO" = true ] || falhar "As três aprovações não apareceram no canal."

  peer lifecycle chaincode commit "${ORDERER[@]}" --channelID "$CANAL" --name "$NOME_CHAINCODE" \
    --version "$VERSAO_CC" --sequence "$SEQUENCIA" --signature-policy "$POLITICA_ENDOSSO" \
    --peerAddresses localhost:7051 --tlsRootCertFiles "$PEER0_ORG1_CA" \
    --peerAddresses localhost:9051 --tlsRootCertFiles "$PEER0_ORG2_CA" \
    --peerAddresses localhost:11051 --tlsRootCertFiles "$PEER0_ORG3_CA" >>"$ARQUIVO_LOG" 2>&1 \
    || falhar "Não foi possível confirmar a definição no canal."
  ok "definição confirmada no canal"
fi

# ---------------------------------------------------------------------------
# Passo 6: conferir em cada organização
#   querycommitted -> mostra a definição que está valendo (versão, sequência, aprovações)
#   uma consulta de teste (ListaNaData) no peer de cada organização: prova que o chaincode
#   roda nos três. É só leitura, então não grava nada no ledger.
# ---------------------------------------------------------------------------
info "Passo 6/6: conferindo nas três organizações"
echo
printf "%-6s %-8s %-10s %-14s %s\n" "Org" "Papel" "Sequência" "Versão" "Consulta de teste"
for org in 1 2 3; do
  setGlobals $org >/dev/null 2>&1
  case $org in 1) papel="CET-RJ";; 2) papel="CET-SP";; 3) papel="SNT";; esac

  DEFINICAO=$(peer lifecycle chaincode querycommitted --channelID "$CANAL" --name "$NOME_CHAINCODE" --output json 2>/dev/null)
  SEQ=$(echo "$DEFINICAO" | jq -r '.sequence // "-"')
  VER=$(echo "$DEFINICAO" | jq -r '.version // "-"')

  # Na primeira consulta o peer liga o contêiner do chaincode, por isso tentamos algumas vezes
  RESPOSTA=""
  for tentativa in $(seq 1 10); do
    RESPOSTA=$(peer chaincode query -C "$CANAL" -n "$NOME_CHAINCODE" -c '{"Args":["ListaNaData","2026-01-01"]}' 2>>"$ARQUIVO_LOG") && break
    RESPOSTA=""
    sleep 3
  done
  printf "%-6s %-8s %-10s %-14s %s\n" "Org$org" "$papel" "$SEQ" "$VER" "${RESPOSTA:-sem resposta}"
  [ -n "$RESPOSTA" ] || falhar "O chaincode não respondeu no peer da Org$org."
done
echo

ok "Chaincode $NOME_CHAINCODE valendo no canal $CANAL com a política $POLITICA_ENDOSSO. Log em $ARQUIVO_LOG"
