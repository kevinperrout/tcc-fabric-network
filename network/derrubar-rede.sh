#!/usr/bin/env bash
# Derruba a rede do TCC: para os contêineres e apaga certificados, blocos e ledgers.
# Depois disso, a rede só volta com: bash network/subir-rede.sh
#
# Uso: bash network/derrubar-rede.sh

# Carrega as configurações (versões, canal, pastas) e as funções auxiliares.
source "$(dirname "${BASH_SOURCE[0]}")/funcoes.sh"

echo "== Derrubando a rede do TCC =="

# Conferências mínimas: Docker funcionando e fabric-samples no lugar.
docker info >/dev/null 2>&1 || falhar "Docker não respondeu. Confira se ele está ligado."
[ -x "$TEST_NETWORK/network.sh" ] || falhar "test-network não encontrada em $TEST_NETWORK."
escolher_compose || falhar "Docker Compose versão 2 não encontrado."

# Proteção para servidor compartilhado: não derrubar a rede de outra pessoa.
conferir_dono_dos_conteineres || falhar "Nada foi alterado."

# "network.sh down" desliga Org1, Org2, Org3 e o orderer, e apaga os arquivos gerados.
# Os avisos "no such volume" que aparecem no log são normais: o script tenta apagar
# também volumes com nomes antigos, que não existem.
iniciar_log "derrubar-rede.sh"
cd "$TEST_NETWORK" || falhar "Pasta $TEST_NETWORK não encontrada."
./network.sh down >>"$ARQUIVO_LOG" 2>&1

# Confere se algum contêiner da rede ficou ligado.
SOBRARAM=""
for nome in $CONTEINERES_REDE; do
  [ -n "$(docker ps -aq --filter "name=^${nome}$")" ] && SOBRARAM="$SOBRARAM $nome"
done
[ -z "$SOBRARAM" ] || falhar "Estes contêineres continuam existindo:$SOBRARAM"
ok "Rede derrubada. Nenhum contêiner da rede ficou ligado."
