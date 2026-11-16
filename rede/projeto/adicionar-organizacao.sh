#!/usr/bin/env bash
# Coloca uma organização nova num canal que já está funcionando.
# O canal guarda na própria configuração quais organizações fazem parte dele. Para
# incluir uma, os administradores da maioria das organizações que já estão no canal
# assinam a mudança, e o orderer grava um bloco novo com a configuração nova.
#
# Antes deste script:
#   1. acrescentar a linha da organização em ORGANIZACOES, no .conf do projeto;
#   2. rede/projeto/1-organizacoes.sh <projeto>   (liga a CA dela e emite os certificados).
# Depois deste script:
#   3. rede/projeto/3-peers.sh <projeto>          (o peer dela entra no canal e recebe os blocos);
#   4. rede/projeto/4-chaincode.sh <projeto>      (instala o chaincode no peer dela e todas
#                                                  as organizações aprovam a definição de novo).
# Uso: rede/projeto/adicionar-organizacao.sh <projeto> <organização>   (ex.: lista-espera cetmg)
source "$(dirname "$0")/../funcoes.sh"
carregar_cefet

echo "== Projeto: adicionar organização ao canal"
carregar_projeto "${1:-}"
achar_org "${2:-}"
O="$P/organizacoes/$ORG"

passo 1/4 "conferir o orderer, o canal e os certificados da $ORG"
curl -s "http://localhost:$ORDERER_PORTA_OPS/healthz" | contem '"status":"OK"' \
  || falhar "o orderer do CEFET não está no ar. Rode antes: rede/cefet/3-subir-orderer.sh"
osnadmin_cefet channel list --channelID "$CANAL" 2>/dev/null | contem "Status: 200" \
  || falhar "o canal $CANAL não está ativo no orderer. Para criar o canal: rede/projeto/2-canal.sh $PROJETO"
[ -f "$O/msp/config.yaml" ] && [ -f "$O/usuarios/Admin@$ORG/msp/signcerts/cert.pem" ] \
  || falhar "faltam os certificados da $ORG. Rode antes: rede/projeto/1-organizacoes.sh $PROJETO"
ok "orderer no ar, canal $CANAL ativo e MSP da $ORG ($MSP) pronto"

passo 2/4 "configuração atual do canal"
D="$P/canal/mudancas/$(date +%Y-%m-%d_%H%M%S)_entrada_$ORG"
mkdir -p "$D"
buscar_config_canal "$D/config-antes.json"
echo "      organizações no canal: $(orgs_no_canal "$D/config-antes.json" | tr '\n' ' ')"
if orgs_no_canal "$D/config-antes.json" | contem -x "$MSP"; then
  rm -rf "$D"
  ok "a $MSP já está no canal $CANAL; nada a mudar"
  echo
  echo "Próximo: rede/projeto/3-peers.sh $PROJETO e rede/projeto/4-chaincode.sh $PROJETO"
  exit 0
fi

passo 3/4 "configuração nova, com a $MSP"
# O configtxgen escreve a definição da organização (MSP e regras) em JSON, a partir de
# um configtx.yaml só com ela, com as mesmas regras das outras organizações.
# O anchor peer (o peer que as outras organizações procuram) não sai no -printOrg;
# ele é acrescentado com o jq, no mesmo formato das outras organizações do canal.
mkdir -p "$D/configtx"
{
  echo "Organizations:"
  configtx_org
} > "$D/configtx/configtx.yaml"
rodar configtxgen -configPath "$D/configtx" -printOrg "$MSP" > "$D/$MSP.json" 2> "$D/configtxgen.log" \
  || { cat "$D/configtxgen.log" >&2; falhar "o configtxgen não gerou a definição da $MSP"; }
rm -f "$D/configtxgen.log"
jq --arg msp "$MSP" --arg host "peer0.$ORG" --argjson porta "$PEER_PORTA" --slurpfile org "$D/$MSP.json" \
  '.channel_group.groups.Application.groups[$msp] = ($org[0]
     | .values.AnchorPeers = {mod_policy: "Admins", value: {anchor_peers: [{host: $host, port: $porta}]}, version: "0"})' \
  "$D/config-antes.json" > "$D/config-depois.json"
ok "definição da $MSP em $D/$MSP.json"

passo 4/4 "assinaturas dos administradores e envio ao orderer"
atualizar_canal "$D"
# O orderer grava o bloco com a configuração nova logo depois de aceitar o pedido
for i in $(seq 1 10); do
  buscar_config_canal "$D/config-confirmada.json" "$D/bloco-confirmado.json"
  orgs_no_canal "$D/config-confirmada.json" | contem -x "$MSP" && break
  sleep 1
done
orgs_no_canal "$D/config-confirmada.json" | contem -x "$MSP" || falhar "a $MSP não aparece na configuração do canal"
ok "a $MSP está no canal $CANAL"
echo "      organizações no canal: $(orgs_no_canal "$D/config-confirmada.json" | tr '\n' ' ')"
echo "      $(assinaturas_do_bloco "$D/bloco-confirmado.json")"
echo "      registro da mudança: $D"

echo
echo "Organização $ORG no canal. Próximos:"
echo "   rede/projeto/3-peers.sh $PROJETO       (o peer0.$ORG entra no canal)"
echo "   rede/projeto/4-chaincode.sh $PROJETO   (chaincode no peer0.$ORG e nova aprovação)"
