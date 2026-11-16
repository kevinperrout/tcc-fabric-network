#!/usr/bin/env bash
# Tira uma organização de um canal que continua funcionando com as outras.
# Os administradores da maioria das organizações do canal assinam a mudança da
# configuração do canal (sem a organização). Depois, os contêineres da organização
# são derrubados, a pasta dela (certificados e chaves) é APAGADA e a linha dela sai
# do .conf do projeto. Os blocos que ela já gravou continuam no livro-razão.
#
# Se a política de endosso do chaincode (POLITICA_ENDOSSO no .conf) cita a organização,
# troque a política e rode rede/projeto/4-chaincode.sh <projeto> antes deste script.
# Uso: rede/projeto/remover-organizacao.sh <projeto> <organização>   (ex.: lista-espera cetmg)
source "$(dirname "$0")/../funcoes.sh"
carregar_cefet

echo "== Projeto: remover organização do canal"
carregar_projeto "${1:-}"
achar_org "${2:-}"
COMPOSE="$P/compose/$PROJETO.yaml"
O="$P/organizacoes/$ORG"

passo 1/5 "conferências e confirmação"
[ ${#ORGANIZACOES[@]} -gt 1 ] \
  || falhar "a $ORG é a única organização do projeto. Para tirar o projeto todo: rede/projeto/remover.sh $PROJETO"
if [[ $POLITICA_ENDOSSO == *"'$MSP."* ]]; then
  falhar "a política de endosso do chaincode cita a $MSP:
       POLITICA_ENDOSSO=\"$POLITICA_ENDOSSO\"
       Troque a política no $CONF (sem a $MSP), rode rede/projeto/4-chaincode.sh $PROJETO
       e depois rode este script de novo."
fi
curl -s "http://localhost:$ORDERER_PORTA_OPS/healthz" | contem '"status":"OK"' \
  || falhar "o orderer do CEFET não está no ar. Rode antes: rede/cefet/3-subir-orderer.sh"
osnadmin_cefet channel list --channelID "$CANAL" 2>/dev/null | contem "Status: 200" \
  || falhar "o canal $CANAL não está ativo no orderer. Para tirar o projeto todo: rede/projeto/remover.sh $PROJETO"
echo "   Isto tira a $ORG ($MSP) do canal $CANAL, derruba os contêineres dela,"
echo "   apaga a pasta $O e tira a linha dela do arquivo $CONF."
read -r -p "   Digite o nome da organização ($ORG) para confirmar: " resposta
[ "$resposta" = "$ORG" ] || falhar "cancelado"
D="$P/canal/mudancas/$(date +%Y-%m-%d_%H%M%S)_saida_$ORG"
mkdir -p "$D"

passo 2/5 "configuração do canal sem a $MSP"
buscar_config_canal "$D/config-antes.json"
echo "      organizações no canal: $(orgs_no_canal "$D/config-antes.json" | tr '\n' ' ')"
if ! orgs_no_canal "$D/config-antes.json" | contem -x "$MSP"; then
  ok "a $MSP já não está no canal $CANAL"
else
  jq --arg msp "$MSP" 'del(.channel_group.groups.Application.groups[$msp])' \
    "$D/config-antes.json" > "$D/config-depois.json"
  atualizar_canal "$D" "$MSP"
  for i in $(seq 1 10); do
    buscar_config_canal "$D/config-confirmada.json" "$D/bloco-confirmado.json"
    orgs_no_canal "$D/config-confirmada.json" | contem -x "$MSP" || break
    sleep 1
  done
  if orgs_no_canal "$D/config-confirmada.json" | contem -x "$MSP"; then
    falhar "a $MSP continua na configuração do canal"
  fi
  ok "a $MSP saiu do canal $CANAL"
  echo "      organizações no canal: $(orgs_no_canal "$D/config-confirmada.json" | tr '\n' ' ')"
  echo "      $(assinaturas_do_bloco "$D/bloco-confirmado.json")"
fi

passo 3/5 "derrubar os contêineres da $ORG"
for c in "peer0.$ORG" "couchdb.$ORG" "ca.$ORG"; do
  if docker container inspect "$c" > /dev/null 2>&1; then
    rodar docker rm -f "$c" > /dev/null
    ok "contêiner $c removido"
  fi
done
# Volume com o livro-razão do peer (o Compose põe o nome do projeto na frente)
if docker volume inspect "${PROJETO}_peer0.$ORG" > /dev/null 2>&1; then
  rodar docker volume rm "${PROJETO}_peer0.$ORG" > /dev/null
  ok "volume ${PROJETO}_peer0.$ORG removido"
fi
# Contêineres e imagens que o peer criou para o chaincode
conteineres=$(docker ps -aq --filter "name=dev-peer0.$ORG-")
[ -z "$conteineres" ] || rodar docker rm -f $conteineres > /dev/null
imagens=$(docker images --filter "reference=dev-peer0.$ORG-*" --format '{{.Repository}}:{{.Tag}}')
[ -z "$imagens" ] || rodar docker rmi $imagens > /dev/null
limpar_sobras_montagem

passo 4/5 "apagar a pasta da $ORG"
apagar_pasta "$O"

passo 5/5 "tirar a $ORG do $CONF e gravar de novo o Docker Compose do projeto"
cp "$CONF" "$D/$(basename "$CONF").antes"
alvo="\"$LINHA_ORG\""
awk -v alvo="$alvo" '{ l = $0; sub(/^[ \t]+/, "", l); sub(/[ \t]+$/, "", l); if (l != alvo) print }' \
  "$CONF" > "$D/conf.novo"
cat "$D/conf.novo" > "$CONF"
rm -f "$D/conf.novo"
carregar_projeto "$CONF" > /dev/null
for linha in "${ORGANIZACOES[@]}"; do
  [ "$linha" != "$LINHA_ORG" ] || falhar "não consegui tirar a linha da $ORG do $CONF. Apague a linha à mão e rode: rede/projeto/1-organizacoes.sh $PROJETO"
done
ok "linha da $ORG tirada do $CONF (cópia do arquivo antigo em $D)"
gravar_compose_projeto "$COMPOSE"
arquivo_gerado "$COMPOSE"

ULTIMA="$D/config-confirmada.json"
[ -f "$ULTIMA" ] || ULTIMA="$D/config-antes.json"
echo
echo "Organização $ORG fora do canal $CANAL. O canal continua com: $(orgs_no_canal "$ULTIMA" | grep -vx "$MSP" | tr '\n' ' ')"
echo "Registro da mudança: $D"
echo "O $CONF mudou: confira com \"git diff\" e faça o commit."
