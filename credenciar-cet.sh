#!/usr/bin/env bash
# Credenciamento de CETs no chaincode movimentacao (contrato v1.5, seção 3.3).
#
# Só o administrador do SNT credencia: o chaincode confere o MSP de quem assinou (SntMSP)
# e o atributo hf.Type = admin, que a CA do SNT põe no certificado do Admin@snt.
# Por isso o script roda na máquina da rede, onde fica a chave desse administrador.
# A transação precisa do endosso pedido pela política do chaincode (POLITICA_ENDOSSO
# no .conf): o peer do SNT e o peer da primeira CET da política que está no projeto.
#
# Uso:
#   ./credenciar-cet.sh <projeto> <MSP> <sigla>           credencia    (ex.: lista-espera CetMgMSP CET-MG)
#   ./credenciar-cet.sh <projeto> --descredenciar <MSP>   descredencia (ex.: lista-espera --descredenciar CetMgMSP)
#   ./credenciar-cet.sh <projeto> --listar                mostra o cadastro (CETs ativas e inativas)
# Com MOSTRAR_COMANDOS=1, mostra os comandos peer com os valores.
source "$(dirname "$0")/rede/funcoes.sh"
carregar_cefet sem_senhas

echo "== Credenciamento de CETs"
carregar_projeto "${1:-}"
[ "$CHAINCODE" = "movimentacao" ] || falhar "o projeto $PROJETO não usa o chaincode movimentacao"

case "${2:-}" in
  --listar)
    ACAO=listar
    ;;
  --descredenciar)
    ACAO=descredenciar
    ALVO_MSP=${3:-}
    [ -n "$ALVO_MSP" ] || falhar "informe o MSP. Exemplo: $0 $PROJETO --descredenciar CetMgMSP"
    FUNCAO=DescredenciarCet
    ARGS=$(jq -cn --arg m "$ALVO_MSP" '[$m]')
    ;;
  "")
    falhar "informe o MSP e a sigla. Exemplos:
       $0 $PROJETO CetMgMSP CET-MG
       $0 $PROJETO --descredenciar CetMgMSP
       $0 $PROJETO --listar"
    ;;
  *)
    ACAO=credenciar
    ALVO_MSP=$2
    ALVO_SIGLA=${3:-}
    [ -n "$ALVO_SIGLA" ] || falhar "informe a sigla da CET. Exemplo: $0 $PROJETO $ALVO_MSP CET-MG"
    FUNCAO=CredenciarCet
    ARGS=$(jq -cn --arg m "$ALVO_MSP" --arg s "$ALVO_SIGLA" '[$m, $s]')
    ;;
esac

# Organização do SNT e a CET que endossa junto (primeira CET da política que está no .conf)
ORG_SNT=""
for linha in "${ORGANIZACOES[@]}"; do
  ler_org "$linha"
  if [ "$MSP" = "SntMSP" ]; then
    ORG_SNT=$ORG
    PORTA_SNT=$PEER_PORTA
  fi
done
[ -n "$ORG_SNT" ] || falhar "o projeto $PROJETO não tem a organização do SNT (SntMSP) no $CONF"

ORG_CET=""
for msp_politica in $(grep -oE "[A-Za-z0-9]+MSP" <<< "$POLITICA_ENDOSSO"); do
  [ "$msp_politica" != "SntMSP" ] || continue
  for linha in "${ORGANIZACOES[@]}"; do
    ler_org "$linha"
    if [ "$MSP" = "$msp_politica" ]; then
      ORG_CET=$ORG
      PORTA_CET=$PEER_PORTA
      break 2
    fi
  done
done
[ -n "$ORG_CET" ] || falhar "nenhuma CET da POLITICA_ENDOSSO está no $CONF"

TEMP=$(mktemp -d)
trap 'rm -rf "$TEMP"' EXIT

# Mostra o cadastro de CETs gravado no ledger (lido no peer do SNT)
mostrar_cadastro() {
  local resposta
  resposta=$(rodar peer chaincode query -C "$CANAL" -n "$CHAINCODE" -c '{"function":"ListarCets","Args":[]}' 2>&1) \
    || falhar "não consegui ler o cadastro: $resposta"
  if [ "$(jq length <<< "$resposta")" = "0" ]; then
    echo "      nenhuma CET cadastrada"
  else
    jq -r '.[] | "      \(.sigla)  \(.mspId)  \(if .ativa then "ativa" else "inativa" end)  (desde \(.atualizadoEm))"' <<< "$resposta"
  fi
}

# Nome e tipo de identidade (hf.Type) de um certificado PEM
nome_certificado() {
  local pem=$1
  echo "$(openssl x509 -noout -subject -nameopt RFC2253 <<< "$pem" | sed 's/^subject=//') ($(openssl x509 -noout -text <<< "$pem" | grep -oE '"hf.Type":"[a-z]+"' || echo 'sem hf.Type'))"
}

altura() {
  peer channel getinfo -c "$CANAL" 2>/dev/null | sed 's/^Blockchain info: //' | jq -r .height
}

if [ "$ACAO" = "listar" ]; then
  passo 1/1 "cadastro de CETs no ledger do canal $CANAL"
  usar_identidade "$ORG_SNT" SntMSP "$PORTA_SNT" User1
  mostrar_cadastro
  exit 0
fi

passo 1/3 "quem assina e quem endossa"
usar_identidade "$ORG_SNT" SntMSP "$PORTA_SNT" Admin
CERT_ADMIN="$CORE_PEER_MSPCONFIGPATH/signcerts/cert.pem"
[ -f "$CERT_ADMIN" ] || falhar "não achei o certificado do Admin@$ORG_SNT ($CERT_ADMIN). O script roda na máquina da rede."
echo "      assina: Admin@$ORG_SNT, $(nome_certificado "$(cat "$CERT_ADMIN")")"
echo "      endossam: peer0.$ORG_SNT e peer0.$ORG_CET (política: $POLITICA_ENDOSSO)"
ALTURA_ANTES=$(altura)
[ -n "$ALTURA_ANTES" ] || falhar "o peer0.$ORG_SNT não respondeu. A rede do projeto está no ar?"
echo "      altura do canal antes: $ALTURA_ANTES"

passo 2/3 "$FUNCAO$(jq -r 'map("\"" + . + "\"") | "(" + join(", ") + ")"' <<< "$ARGS")"
SAIDA=$(rodar peer chaincode invoke -o "orderer.cefet:$ORDERER_PORTA" --tls --cafile "$ORDERER_CA" \
  -C "$CANAL" -n "$CHAINCODE" \
  --peerAddresses "peer0.$ORG_SNT:$PORTA_SNT" --tlsRootCertFiles "$P/organizacoes/$ORG_SNT/peers/peer0.$ORG_SNT/tls/ca.crt" \
  --peerAddresses "peer0.$ORG_CET:$PORTA_CET" --tlsRootCertFiles "$P/organizacoes/$ORG_CET/peers/peer0.$ORG_CET/tls/ca.crt" \
  --waitForEvent -c "$(jq -cn --arg f "$FUNCAO" --argjson a "$ARGS" '{function:$f, Args:$a}')" 2>&1) || true
if ! grep -q "committed with status (VALID)" <<< "$SAIDA"; then
  MENSAGEM=$(grep -oE 'message:"[^"]*"' <<< "$SAIDA" | head -1 | sed -E 's/^message:"(.*)"$/\1/')
  [ -n "$MENSAGEM" ] || MENSAGEM=$(grep -E "Error|status \(" <<< "$SAIDA" | head -2)
  falhar "recusado: $(printf '%b' "$MENSAGEM")
       Nada foi gravado no cadastro."
fi
TXID=$(grep -oE 'txid \[[0-9a-f]{64}\]' <<< "$SAIDA" | head -1 | grep -oE '[0-9a-f]{64}')
ok "gravado (VALID), txid $TXID"

passo 3/3 "o bloco da transação e o cadastro"
ALTURA_DEPOIS=$(altura)
NUMERO=""
for ((n = ALTURA_DEPOIS - 1; n >= ALTURA_ANTES && n >= 0; n--)); do
  peer channel fetch "$n" "$TEMP/bloco.pb" -c "$CANAL" > /dev/null 2>&1 || continue
  configtxlator proto_decode --type common.Block --input "$TEMP/bloco.pb" --output "$TEMP/bloco.json"
  if [ "$(jq -r '.data.data[0].payload.header.channel_header.tx_id' "$TEMP/bloco.json")" = "$TXID" ]; then
    NUMERO=$n
    break
  fi
done
if [ -z "$NUMERO" ]; then
  aviso "não achei o bloco do txid $TXID entre as alturas $ALTURA_ANTES e $ALTURA_DEPOIS"
else
  TX='.data.data[0].payload'
  echo "      bloco $NUMERO, gravado em $(jq -r "$TX.header.channel_header.timestamp" "$TEMP/bloco.json")"
  echo "      assinou: $(jq -r "$TX.header.signature_header.creator.mspid" "$TEMP/bloco.json"), $(nome_certificado "$(jq -r "$TX.header.signature_header.creator.id_bytes" "$TEMP/bloco.json" | base64 -d)")"
  for endossante in $(jq -r "$TX.data.actions[0].payload.action.endorsements[].endorser" "$TEMP/bloco.json"); do
    base64 -d <<< "$endossante" > "$TEMP/endossante.pb"
    configtxlator proto_decode --type msp.SerializedIdentity --input "$TEMP/endossante.pb" --output "$TEMP/endossante.json"
    echo "      endossou: $(jq -r .mspid "$TEMP/endossante.json"), $(nome_certificado "$(jq -r .id_bytes "$TEMP/endossante.json" | base64 -d)")"
  done
  CODIGO=$(jq -r '.metadata.metadata[2]' "$TEMP/bloco.json" | base64 -d | od -An -tu1 | tr -d ' ')
  echo "      código de validação: $CODIGO $( [ "$CODIGO" = "0" ] && echo "(VALID)" )"
fi
echo "      altura do canal depois: $ALTURA_DEPOIS"
echo "      cadastro de CETs no ledger:"
usar_identidade "$ORG_SNT" SntMSP "$PORTA_SNT" User1
mostrar_cadastro

echo
if [ "$ACAO" = "credenciar" ]; then
  echo "CET $ALVO_SIGLA ($ALVO_MSP) credenciada no canal $CANAL. Para gravar, a organização precisa estar"
  echo "no canal e na POLITICA_ENDOSSO, e a aplicação precisa do token dela (README da raiz)."
else
  echo "CET $ALVO_MSP descredenciada no canal $CANAL: não grava eventos novos; o histórico continua."
fi
