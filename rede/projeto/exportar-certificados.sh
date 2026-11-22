#!/usr/bin/env bash
# Junta num arquivo só o que uma aplicação precisa para falar com os peers do projeto:
# de cada organização, o certificado e a chave do User1 e o certificado da CA de TLS do peer.
# Não leva administradores nem CAs: com esses arquivos, a aplicação só grava e consulta
# pelo chaincode, como o User1 de cada organização.
# Uso: rede/projeto/exportar-certificados.sh <projeto>      (ex.: lista-espera)
source "$(dirname "$0")/../funcoes.sh"
carregar_cefet sem_senhas

echo "== Projeto: certificados para a aplicação"
carregar_projeto "${1:-}"
ARQUIVO="$P/aplicacao-$PROJETO.tar.gz"
TEMP=$(mktemp -d)
trap 'rm -rf "$TEMP"' EXIT

passo 1/3 "User1 e certificado de TLS do peer de cada organização"
for linha in "${ORGANIZACOES[@]}"; do
  ler_org "$linha"
  O="$P/organizacoes/$ORG"
  U="$O/usuarios/User1@$ORG/msp"
  [ -f "$U/signcerts/cert.pem" ] && [ -f "$O/peers/peer0.$ORG/tls/ca.crt" ] \
    || falhar "faltam os certificados da $ORG. Rode antes: rede/projeto/1-organizacoes.sh $PROJETO"
  D="$TEMP/organizacoes/$ORG"
  mkdir -p "$D/usuarios/User1@$ORG/msp/signcerts" "$D/usuarios/User1@$ORG/msp/keystore" "$D/peers/peer0.$ORG/tls"
  cp "$U"/signcerts/* "$D/usuarios/User1@$ORG/msp/signcerts/"
  cp "$U"/keystore/* "$D/usuarios/User1@$ORG/msp/keystore/"
  cp "$O/peers/peer0.$ORG/tls/ca.crt" "$D/peers/peer0.$ORG/tls/"
  ok "$ORG ($MSP)"
done

passo 2/3 "gravar o arquivo"
# Só o dono lê: o arquivo leva chaves privadas
chmod -R go-rwx "$TEMP/organizacoes"
rodar tar -czf "$ARQUIVO" -C "$TEMP" organizacoes
chmod 600 "$ARQUIVO"
tar -tzf "$ARQUIVO" | grep -v '/$' | sed 's/^/      /'
ok "arquivo: $ARQUIVO"

passo 3/3 "o que a aplicação precisa saber"
echo "   Peers e organizações (os nomes precisam apontar para $IP_REDE na máquina da aplicação):"
for linha in "${ORGANIZACOES[@]}"; do
  ler_org "$linha"
  echo "      peer0.$ORG:$PEER_PORTA   MSP $MSP"
done
echo "   Canal: $CANAL   Chaincode: $CHAINCODE"

# A pasta antiga sai antes: o nome da chave privada (..._sk) muda a cada matrícula, e o tar
# deixaria a chave da rede anterior ao lado da nova (a aplicação lê um arquivo da keystore).
echo
echo "Na máquina da aplicação, abrir o arquivo dentro de ~/projetos/$PROJETO (o rm tira os certificados de uma rede anterior):"
echo "   rm -rf ~/projetos/$PROJETO/organizacoes && mkdir -p ~/projetos/$PROJETO && tar -xzf aplicacao-$PROJETO.tar.gz -C ~/projetos/$PROJETO"
echo "O arquivo tem chaves privadas: não vai para o Git, e as cópias são apagadas depois de abertas."
