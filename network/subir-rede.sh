#!/usr/bin/env bash
# Sobe a rede do TCC do zero:
#   Org1 = CET-RJ, Org2 = CET-SP e Org3 = SNT, todas no canal "lista-espera",
#   cada uma com seu peer, sua CA (autoridade certificadora) e seu CouchDB.
#
# É a Etapa 13 do diário, feita de forma automática e com conferências.
# Se a rede já estiver no ar, ela é derrubada e criada de novo (o ledger é apagado).
#
# Uso: bash network/subir-rede.sh

# Carrega as configurações (versões, canal, pastas) e as funções auxiliares.
source "$(dirname "${BASH_SOURCE[0]}")/funcoes.sh"

echo "== Subindo a rede do TCC (canal $CANAL) =="

# ---------------------------------------------------------------------------
# Passo 1: conferir o ambiente ANTES de mexer em qualquer coisa.
# Se faltar algo (Docker, versões, fabric-samples), o script para aqui e nada é alterado.
# ---------------------------------------------------------------------------
info "Passo 1/7: conferindo o ambiente"
bash "$PASTA_NETWORK/verificar-ambiente.sh" >/dev/null 2>&1 || {
  bash "$PASTA_NETWORK/verificar-ambiente.sh"   # roda de novo mostrando os problemas
  falhar "O ambiente não está pronto. Nada foi alterado."
}
escolher_compose                 # garante o uso do Docker Compose versão 2
conferir_dono_dos_conteineres || falhar "Nada foi alterado."   # não mexe em rede de outra pessoa
ok "ambiente pronto"

# A partir daqui, tudo o que os scripts do Fabric imprimem vai para um arquivo de log,
# para a tela mostrar só o resumo. Em caso de erro, as últimas linhas do log aparecem.
iniciar_log "subir-rede.sh"
cd "$TEST_NETWORK" || falhar "Pasta $TEST_NETWORK não encontrada."

# ---------------------------------------------------------------------------
# Passo 2: derrubar qualquer rede anterior.
# "network.sh down" para os contêineres e apaga certificados, blocos e ledgers antigos.
# Assim a rede nova começa limpa, sempre do mesmo jeito.
# ---------------------------------------------------------------------------
info "Passo 2/7: derrubando a rede anterior (se houver)"
./network.sh down >>"$ARQUIVO_LOG" 2>&1

# Com a rede antiga desligada, as portas precisam estar livres. Se outro programa
# estiver usando alguma, paramos agora, antes de criar qualquer coisa.
for porta in $PORTAS_REDE; do
  if timeout 1 bash -c "echo > /dev/tcp/127.0.0.1/$porta" 2>/dev/null; then
    falhar "A porta $porta está em uso por outro programa. Libere a porta e rode de novo."
  fi
done
ok "rede anterior derrubada e portas livres"

# ---------------------------------------------------------------------------
# Passo 3: subir Org1 (CET-RJ), Org2 (CET-SP) e o orderer, e criar o canal.
#   up            -> liga os contêineres
#   createChannel -> cria o canal e coloca os peers da Org1 e da Org2 nele
#   -c            -> nome do canal
#   -ca           -> certificados emitidos por CAs (como numa rede real), e não pelo cryptogen
#   -s couchdb    -> world state no CouchDB (permite as consultas ricas do chaincode)
# ---------------------------------------------------------------------------
info "Passo 3/7: subindo CET-RJ (Org1), CET-SP (Org2) e o orderer, e criando o canal"
./network.sh up createChannel -c "$CANAL" -ca -s couchdb >>"$ARQUIVO_LOG" 2>&1 \
  || falhar "Não foi possível subir a rede ou criar o canal."
ok "canal $CANAL criado com CET-RJ e CET-SP"

# ---------------------------------------------------------------------------
# Passo 4: acrescentar a Org3 (SNT) com o script oficial addOrg3.
# Ele cria a identidade da Org3, liga o peer, a CA e o CouchDB dela, e envia ao
# orderer uma atualização do canal assinada pelas Org1 e Org2 ("deixem a Org3 entrar").
# Na Etapa 13, a última parte desse script (colocar o peer no canal) falhou por pressa,
# então aqui não confiamos no resultado dele: os passos 5 e 6 conferem e completam.
# ---------------------------------------------------------------------------
info "Passo 4/7: acrescentando o SNT (Org3) ao canal"
( cd addOrg3 && ./addOrg3.sh up -c "$CANAL" -ca -s couchdb ) >>"$ARQUIVO_LOG" 2>&1

# Prepara o terminal para usar o programa "peer" (setGlobals 1, 2 ou 3 escolhe a organização).
carregar_variaveis_fabric
PASTA_TEMP=$(mktemp -d)
trap 'rm -rf "$PASTA_TEMP"' EXIT

# Lê a configuração atual do canal (quem são os membros, anchor peers...) em formato JSON.
#   peer channel fetch config -> baixa do orderer o último bloco de configuração
#   configtxlator             -> converte esse bloco (binário) para JSON
#   jq                        -> pega só a parte da configuração
config_do_canal() {
  setGlobals 1 >/dev/null 2>&1
  peer channel fetch config "$PASTA_TEMP/config.pb" -o localhost:7050 \
    --ordererTLSHostnameOverride orderer.example.com -c "$CANAL" --tls --cafile "$ORDERER_CA" >/dev/null 2>&1 || return 1
  configtxlator proto_decode --input "$PASTA_TEMP/config.pb" --type common.Block 2>/dev/null \
    | jq '.data.data[0].payload.data.config'
}

# Espera (até 60 segundos) a Org3 aparecer como membro na configuração do canal.
# O orderer junta transações por até 2 segundos antes de fechar um bloco, por isso a espera.
ORG3_MEMBRO=false
for tentativa in $(seq 1 20); do
  if config_do_canal | jq -e '.channel_group.groups.Application.groups.Org3MSP != null' >/dev/null 2>&1; then
    ORG3_MEMBRO=true
    break
  fi
  sleep 3
done
[ "$ORG3_MEMBRO" = true ] || falhar "A Org3 não entrou na configuração do canal."
ok "SNT (Org3) é membro do canal"

# ---------------------------------------------------------------------------
# Passo 5: colocar o peer do SNT no canal (se o addOrg3 não tiver conseguido).
#   peer channel list  -> mostra em quais canais o peer da Org3 já está
#   peer channel fetch 0 -> baixa o bloco 0 (o "registro de nascimento" do canal)
#   peer channel join  -> o peer entra no canal a partir do bloco 0 e baixa o resto sozinho
# ---------------------------------------------------------------------------
info "Passo 5/7: colocando o peer do SNT no canal"
setGlobals 3 >/dev/null 2>&1
if peer channel list 2>/dev/null | grep -qx "$CANAL"; then
  ok "o peer do SNT já estava no canal"
else
  BLOCO0="$TEST_NETWORK/channel-artifacts/$CANAL.block"
  ENTROU=false
  for tentativa in $(seq 1 10); do
    if peer channel fetch 0 "$BLOCO0" -o localhost:7050 --ordererTLSHostnameOverride orderer.example.com \
         -c "$CANAL" --tls --cafile "$ORDERER_CA" >>"$ARQUIVO_LOG" 2>&1 \
       && peer channel join -b "$BLOCO0" >>"$ARQUIVO_LOG" 2>&1; then
      ENTROU=true
      break
    fi
    sleep 3
  done
  [ "$ENTROU" = true ] || falhar "O peer do SNT não conseguiu entrar no canal."
  ok "peer do SNT entrou no canal"
fi

# ---------------------------------------------------------------------------
# Passo 6: definir o anchor peer do SNT (se ainda não estiver definido).
# Anchor peer é o endereço que os peers das outras organizações usam para encontrar
# o peer do SNT. A definição vira mais um bloco de configuração no canal.
# ---------------------------------------------------------------------------
info "Passo 6/7: definindo o anchor peer do SNT"
if config_do_canal | jq -e '.channel_group.groups.Application.groups.Org3MSP.values.AnchorPeers != null' >/dev/null 2>&1; then
  ok "anchor peer do SNT já estava definido"
else
  ./scripts/setAnchorPeer.sh 3 "$CANAL" >>"$ARQUIVO_LOG" 2>&1 || falhar "Não foi possível definir o anchor peer do SNT."
  ok "anchor peer do SNT definido"
fi

# ---------------------------------------------------------------------------
# Passo 7: conferir que as três organizações têm a mesma cópia do ledger.
# Cada peer informa a altura (quantos blocos tem) e o hash do último bloco.
# Os três precisam ser iguais. Esperamos até 60 segundos para todos alcançarem.
# ---------------------------------------------------------------------------
info "Passo 7/7: conferindo se os três peers têm o mesmo ledger"
IGUAIS=false
for tentativa in $(seq 1 20); do
  A1=$(altura_do_canal 1); A2=$(altura_do_canal 2); A3=$(altura_do_canal 3)
  H1=$(hash_do_canal 1);   H2=$(hash_do_canal 2);   H3=$(hash_do_canal 3)
  if [ -n "$A1" ] && [ "$A1" = "$A2" ] && [ "$A1" = "$A3" ] && [ -n "$H1" ] && [ "$H1" = "$H2" ] && [ "$H1" = "$H3" ]; then
    IGUAIS=true
    break
  fi
  sleep 3
done

echo
printf "%-6s %-10s %-8s %-7s %s\n" "Org" "MSP" "Papel" "Altura" "Hash do último bloco"
printf "%-6s %-10s %-8s %-7s %s\n" "Org1" "Org1MSP" "CET-RJ" "${A1:--}" "${H1:--}"
printf "%-6s %-10s %-8s %-7s %s\n" "Org2" "Org2MSP" "CET-SP" "${A2:--}" "${H2:--}"
printf "%-6s %-10s %-8s %-7s %s\n" "Org3" "Org3MSP" "SNT"    "${A3:--}" "${H3:--}"
echo

[ "$IGUAIS" = true ] || falhar "Os três peers não chegaram à mesma altura e ao mesmo hash."
ok "Rede do TCC no ar: CET-RJ, CET-SP e SNT no canal $CANAL. Log completo em $ARQUIVO_LOG"
