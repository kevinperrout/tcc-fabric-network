# shellcheck shell=bash
# Configuração da rede do TCC.
# Se algo precisar mudar (versão, nome do canal, pasta), muda só aqui.
# Este arquivo não é executado sozinho: os outros scripts fazem "source" dele.

# Versões fixadas no projeto. Foram testadas juntas e não devem mudar durante o TCC.
VERSAO_FABRIC="2.5.16"
VERSAO_FABRIC_CA="1.5.15"

# O fabric-samples não tem uma versão "2.5" marcada, então fixamos o commit exato
# que a dupla testou. Assim o servidor do CEFET usa os mesmos scripts da test-network
# que usamos no nosso computador, mesmo que o fabric-samples mude no futuro.
COMMIT_FABRIC_SAMPLES="5789681b4f4d24e58fa40f19a69f5496892374b6"

# Nome do canal da lista de espera.
CANAL="lista-espera"

# Pasta do fabric-samples. Por padrão fica ao lado da pasta do repositório:
#   ~/tcc2/tcc-fabric-network   (repositório)
#   ~/tcc2/fabric-samples       (fabric-samples)
# Para usar outro lugar, rode assim: FABRIC_SAMPLES_DIR=/outro/caminho bash network/subir-rede.sh
if [ -z "$FABRIC_SAMPLES_DIR" ]; then
  PADRAO_AO_LADO="$(cd "$PASTA_NETWORK/../.." && pwd)/fabric-samples"
  if [ -d "$PADRAO_AO_LADO" ]; then
    FABRIC_SAMPLES_DIR="$PADRAO_AO_LADO"
  elif [ -d "$HOME/tcc2/fabric-samples" ]; then
    FABRIC_SAMPLES_DIR="$HOME/tcc2/fabric-samples"
  else
    FABRIC_SAMPLES_DIR="$PADRAO_AO_LADO"
  fi
fi


# Portas que a rede usa no computador. Precisam estar livres antes de subir.
#   orderer: 7050, 7053 e 9443 | peers: 7051, 9051 e 11051 (operações em 9444 e 9445)
#   CAs: 7054, 8054, 9054 e 11054 (operações em 17054, 18054 e 19054)
#   CouchDB: 5984, 7984 e 9984
PORTAS_REDE="7050 7053 9443 7051 9444 9051 9445 11051 7054 17054 8054 18054 9054 19054 11054 5984 7984 9984"

# Nomes dos contêineres da rede (usados para conferir se a rede está no ar).
CONTEINERES_REDE="orderer.example.com peer0.org1.example.com peer0.org2.example.com peer0.org3.example.com ca_orderer ca_org1 ca_org2 ca_org3 couchdb0 couchdb1 couchdb4"

# Chaincode do projeto (usado pelo instalar-chaincode.sh)
NOME_CHAINCODE="movimentacao"
PASTA_CHAINCODE="$(cd "$PASTA_NETWORK/.." && pwd)/chaincode/movimentacao"

# Política de endosso: toda movimentação precisa da aprovação do peer do SNT (Org3)
# E da aprovação do peer de uma das CETs (Org1 = CET-RJ ou Org2 = CET-SP).
POLITICA_ENDOSSO="AND('Org3MSP.peer',OR('Org1MSP.peer','Org2MSP.peer'))"
