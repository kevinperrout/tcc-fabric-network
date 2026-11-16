# Comandos de cada script

Este arquivo mostra, script por script, os comandos que rodam e o que cada um faz. Os passos têm os mesmos números que os scripts mostram na tela (`== Passo 2/6: ...`).

- **Valores:** os do projeto `lista-espera`, com a configuração padrão de `cefet/cefet.conf`.
- **Pasta pessoal:** aparece como `~`.
- **Atalhos usados abaixo:**

  ```bash
  O=~/rede-cefet/organizacoes/cefet        # organização CEFET
  P=~/projetos/lista-espera                # projeto
  ```

- **Senhas:** `<senha do registrador>` e `<senha das identidades>` são as do `rede/segredos.env`.
- **Na sua máquina:** `MOSTRAR_COMANDOS=1` antes do script mostra cada comando com os valores reais (ver o README).

Os comandos que só conferem alguma coisa (se um arquivo existe, se um contêiner já está no ar) aparecem aqui quando ajudam a entender o script. Por causa deles, rodar um script de novo pula o que já foi feito.

## Funções comuns (`funcoes.sh`)

Os scripts repetem muitas operações. Elas ficam em funções, no `funcoes.sh`:

| Função | O que faz | Comandos |
|---|---|---|
| `carregar_cefet` | Lê o `cefet.conf` e o `segredos.env`; põe os programas do Fabric no caminho | `export PATH=~/fabric/bin:$PATH` e `export FABRIC_CFG_PATH=~/fabric/config` |
| `carregar_projeto` | Lê o arquivo do projeto em `listagem-projetos/` | `source rede/listagem-projetos/lista-espera.conf` |
| `achar_org` | Acha a linha de uma organização em `ORGANIZACOES` | (só leitura da lista) |
| `garantir_nomes` | Acrescenta ao `/etc/hosts` os nomes que ainda não estão lá | `getent hosts <nome>` e `sudo tee -a /etc/hosts` |
| `esperar_saude` | Espera um serviço responder, até 2 minutos | `curl -s http://localhost:<porta>/healthz` até aparecer `{"status":"OK"}` |
| `configurar_ca` | Grava a configuração de uma CA | arquivo `fabric-ca-server-config.yaml` |
| `preparar_msp_org` | Matricula o registrador e monta o MSP da organização | `fabric-ca-client enroll` e o `config.yaml` |
| `cadastrar` | Cadastra uma identidade na CA | `fabric-ca-client register` |
| `matricular` | Pede os certificados de uma identidade | `fabric-ca-client enroll` |
| `usar_identidade` | Faz o comando `peer` agir como o `Admin` ou o `User1` de uma organização | variáveis `CORE_PEER_*` |
| `esperar_peer` | Espera o peer aceitar conexões na porta dele, até 2 minutos | `peer channel list` até responder |
| `osnadmin_cefet` | Fala com a porta de administração do orderer, como `Admin@cefet` | `osnadmin ... --client-cert ... --client-key ...` |
| `gravar_compose_projeto` | Grava o Docker Compose do projeto, com as organizações do `.conf` | arquivo `compose/<projeto>.yaml` |
| `configtx_org` | Escreve o trecho de uma organização no `configtx.yaml` (MSP, políticas e peer âncora) | (texto do `configtx.yaml`) |
| `usar_admin_cefet` | Faz o comando `peer` agir como o `Admin@cefet`, só para buscar blocos no orderer | variáveis `CORE_PEER_*` |
| `buscar_bloco` | Busca no orderer um bloco do canal (o 0 ou o da configuração atual) | `peer channel fetch oldest` ou `peer channel fetch config` |
| `buscar_config_canal` | Grava em JSON a configuração atual do canal | `peer channel fetch config`, `configtxlator proto_decode` e `jq` |
| `atualizar_canal` | Monta o pedido de mudança da configuração do canal, colhe as assinaturas e envia ao orderer | `configtxlator compute_update`, `peer channel signconfigtx` e `peer channel update` |

## `cefet/1-preparar-maquina.sh`

**Passo 1/4: programas da máquina.**

```bash
command -v docker curl jq git openssl
docker compose version
docker info
```

- **`docker info`:** só responde se o Docker estiver ligado e o usuário puder falar com ele (grupo `docker`).

**Passo 2/4: programas do Fabric.** Se `peer version` e `fabric-ca-client version` já mostram as versões certas, o passo é pulado.

```bash
mkdir -p ~/fabric && cd ~/fabric
curl -sSLO https://raw.githubusercontent.com/hyperledger/fabric/main/scripts/install-fabric.sh
chmod +x install-fabric.sh
./install-fabric.sh --fabric-version 2.5.16 --ca-version 1.5.15 binary
```

- **`install-fabric.sh`:** script oficial de instalação do Fabric.
- **`binary`:** baixa só os programas, sem o fabric-samples:
  - **`~/fabric/bin`:** `peer`, `orderer`, `configtxgen`, `osnadmin`, `fabric-ca-client`, `fabric-ca-server` e outros;
  - **`~/fabric/config`:** os arquivos de configuração de exemplo (`core.yaml`, `orderer.yaml`, `configtx.yaml`). O comando `peer` precisa do `core.yaml`, por isso o `FABRIC_CFG_PATH` aponta para essa pasta.

**Passo 3/4: imagens Docker.**

```bash
./install-fabric.sh --fabric-version 2.5.16 --ca-version 1.5.15 docker
docker pull hyperledger/fabric-nodeenv:2.5
docker pull couchdb:3.4.2
docker pull node:22-slim
```

| Imagem | Para quê |
|---|---|
| `hyperledger/fabric-ca:1.5.15` | As CAs |
| `hyperledger/fabric-orderer:2.5.16` | O orderer do CEFET |
| `hyperledger/fabric-peer:2.5.16` | Os peers |
| `hyperledger/fabric-ccenv` e `fabric-baseos` | Chaincode em Go (vêm junto; não usados por estes projetos) |
| `hyperledger/fabric-nodeenv:2.5` | Onde o peer roda o chaincode em Node.js |
| `couchdb:3.4.2` | Banco de estado dos peers que usam CouchDB |
| `node:22-slim` | Compilar chaincode em TypeScript e apagar o registro do Raft de um canal removido |

**Passo 4/4: caminho dos programas.** Só se o `~/.bashrc` ainda não tiver a linha:

```bash
echo 'export PATH=$HOME/fabric/bin:$PATH' >> ~/.bashrc
```

- **`~/.bashrc`:** roda toda vez que um terminal abre. Assim, `peer`, `osnadmin` e os outros programas funcionam de qualquer pasta.

## `cefet/2-subir-ca.sh`

**Passo 1/6: nomes no `/etc/hosts`.**

```bash
echo "192.168.56.10 ca.cefet orderer.cefet" | sudo tee -a /etc/hosts
```

- **Por quê:** os certificados de TLS têm o nome do servidor (`orderer.cefet`), e os comandos só aceitam a conexão se o nome usado bater com o do certificado.

**Passo 2/6: configuração da CA.** Grava `$O/ca/fabric-ca-server-config.yaml`. Partes principais:

```yaml
port: 9054              # porta da CA
tls:
  enabled: true         # a CA só fala por TLS
ca:
  name: ca-cefet
registry:
  identities:
    - name: registrador # conta que cadastra as outras identidades; criada na primeira partida
      pass: <senha do registrador>
signing:
  default:              # certificados de identidade: valem 1 ano
    expiry: 8760h
  profiles:
    tls:                # certificados de TLS (server auth e client auth)
csr:
  cn: ca.cefet          # dados do certificado raiz da CA (vale 15 anos)
  names:
    - C: BR
      ST: Rio de Janeiro
      L: Nova Friburgo
      O: CEFET-RJ
operations:
  listenAddress: 0.0.0.0:19054   # /healthz
```

**Passo 3/6: Docker Compose da rede do CEFET.** Grava `~/rede-cefet/compose/rede-cefet.yaml`, com:

- **`name: rede-cefet`:** nome do conjunto de contêineres; o volume do orderer fica `rede-cefet_orderer.cefet`.
- **Rede Docker `rede-cefet`:** os contêineres dos projetos entram nela depois, e se encontram pelo nome.
- **`ca.cefet`:** imagem `fabric-ca:1.5.15`, com a pasta `$O/ca` montada como pasta da CA.
- **`orderer.cefet`:** imagem `fabric-orderer:2.5.16`. As variáveis principais:

  | Variável | Valor | Para quê |
  |---|---|---|
  | `ORDERER_GENERAL_LOCALMSPID` | `CefetMSP` | Organização dona do orderer |
  | `ORDERER_GENERAL_TLS_*` | `server.crt`, `server.key`, `ca.crt` | TLS na porta 7050 |
  | `ORDERER_GENERAL_BOOTSTRAPMETHOD` | `none` | Começa sem canal nenhum |
  | `ORDERER_CHANNELPARTICIPATION_ENABLED` | `true` | Canais ativados e removidos pelo `osnadmin` |
  | `ORDERER_ADMIN_LISTENADDRESS` | `0.0.0.0:7053` | Porta de administração |
  | `ORDERER_ADMIN_TLS_CLIENTROOTCAS` | `ca.crt` do CEFET | Na porta 7053 só entra quem tem certificado de cliente emitido pela CA do CEFET |
  | `ORDERER_OPERATIONS_LISTENADDRESS` | `0.0.0.0:9443` | `/healthz` e métricas |

- **Certificados:** montados só para leitura (`:ro`).
- **`restart: unless-stopped`:** os dois contêineres voltam sozinhos depois de reiniciar a máquina.

**Passo 4/6: ligar a CA.**

```bash
docker compose -f ~/rede-cefet/compose/rede-cefet.yaml up -d ca.cefet
curl -s http://localhost:19054/healthz
```

- **Na primeira partida,** a CA cria:
  - o certificado raiz `$O/ca/ca-cert.pem`;
  - a chave dele;
  - o banco SQLite com a conta `registrador`.

**Passo 5/6: registrador, MSP do CEFET e cadastros.**

```bash
export FABRIC_CA_CLIENT_HOME=$O/registrador

fabric-ca-client enroll -u https://registrador:<senha do registrador>@ca.cefet:9054 \
  --caname ca-cefet --tls.certfiles $O/ca/ca-cert.pem
```

- **`enroll` do registrador:** pega o certificado da conta que pode cadastrar.
- **`--tls.certfiles`:** o certificado raiz da CA, para confiar no TLS da própria CA.

Depois, o MSP da organização, a pasta que diz "quem é do CEFET":

```bash
mkdir -p $O/msp/cacerts $O/msp/tlscacerts
cp $O/registrador/msp/cacerts/ca-cefet-9054-ca-cefet.pem $O/msp/cacerts/
cp $O/registrador/msp/cacerts/ca-cefet-9054-ca-cefet.pem $O/msp/tlscacerts/
```

E o `$O/msp/config.yaml`, que liga as NodeOUs:

```yaml
NodeOUs:
  Enable: true
  ClientOUIdentifier:
    Certificate: cacerts/ca-cefet-9054-ca-cefet.pem
    OrganizationalUnitIdentifier: client
  PeerOUIdentifier:      { ... OrganizationalUnitIdentifier: peer }
  AdminOUIdentifier:     { ... OrganizationalUnitIdentifier: admin }
  OrdererOUIdentifier:   { ... OrganizationalUnitIdentifier: orderer }
```

- **NodeOUs:** o papel de cada identidade (cliente, peer, administrador, orderer) vem do campo OU do certificado, que a CA preenche com o tipo do cadastro (`--id.type`). Por isso uma política pode pedir `CefetMSP.admin` ou `CetRjMSP.peer`.

Os cadastros:

```bash
fabric-ca-client register --id.name orderer.cefet --id.secret <senha das identidades> --id.type orderer \
  --caname ca-cefet --tls.certfiles $O/ca/ca-cert.pem
fabric-ca-client register --id.name admin.cefet --id.secret <senha das identidades> --id.type admin \
  --caname ca-cefet --tls.certfiles $O/ca/ca-cert.pem
```

- **`register`:** cria na CA o nome, a senha e o tipo. Ainda não existe certificado.
- **Já cadastrado:** antes, `fabric-ca-client identity list --id <nome>` confere; se o nome já existe, o cadastro é pulado.

**Passo 6/6: certificados do orderer e do administrador.**

```bash
NOMES="C=BR,ST=Rio de Janeiro,L=Nova Friburgo,O=CEFET-RJ"

# orderer: identidade
fabric-ca-client enroll -u https://orderer.cefet:<senha das identidades>@ca.cefet:9054 \
  -M $O/orderers/orderer.cefet/msp --caname ca-cefet --tls.certfiles $O/ca/ca-cert.pem --csr.names "$NOMES"
cp $O/msp/config.yaml $O/orderers/orderer.cefet/msp/

# orderer: TLS de servidor
fabric-ca-client enroll -u https://orderer.cefet:<senha das identidades>@ca.cefet:9054 \
  -M $O/orderers/orderer.cefet/tls --enrollment.profile tls --csr.hosts orderer.cefet,localhost \
  --caname ca-cefet --tls.certfiles $O/ca/ca-cert.pem --csr.names "$NOMES"
cp $O/orderers/orderer.cefet/tls/tlscacerts/* $O/orderers/orderer.cefet/tls/ca.crt
cp $O/orderers/orderer.cefet/tls/signcerts/*  $O/orderers/orderer.cefet/tls/server.crt
cp $O/orderers/orderer.cefet/tls/keystore/*   $O/orderers/orderer.cefet/tls/server.key
```

- **`enroll`:** usa o nome e a senha do cadastro para pedir o certificado. A chave privada é criada aqui, na pasta `keystore/`, e nunca passa pela CA; a CA só assina a parte pública.
- **`-M`:** pasta onde o certificado e a chave são gravados.
- **`--csr.names`:** país, estado, cidade e organização no certificado.
- **`--enrollment.profile tls`:** usa o perfil `tls` da CA, próprio para TLS.
- **`--csr.hosts`:** os nomes do servidor que vão no certificado de TLS.
- **`cp`:** nomes fixos (`ca.crt`, `server.crt`, `server.key`), mais fáceis de apontar no Compose.

O administrador do CEFET recebe o mesmo par, com duas diferenças:
- **pastas:** `$O/usuarios/Admin@cefet/msp` e `.../tls`;
- **TLS:** de cliente, sem `--csr.hosts`, com os arquivos `client.crt` e `client.key`. É o certificado que o `osnadmin` apresenta na porta 7053.

Para terminar, a conferência:

```bash
openssl verify -CAfile $O/ca/ca-cert.pem \
  $O/orderers/orderer.cefet/msp/signcerts/cert.pem $O/orderers/orderer.cefet/tls/server.crt \
  $O/usuarios/Admin@cefet/msp/signcerts/cert.pem $O/usuarios/Admin@cefet/tls/client.crt
```

Cada certificado tem que responder `OK`: foi assinado pela CA do CEFET.

## `cefet/3-subir-orderer.sh`

**Passo 1/3:** confere se existem o `server.crt` do orderer e o Compose.

**Passo 2/3: ligar o orderer.**

```bash
docker compose -f ~/rede-cefet/compose/rede-cefet.yaml up -d orderer.cefet
curl -s http://localhost:9443/healthz
```

**Passo 3/3: canais atendidos.**

```bash
osnadmin channel list -o orderer.cefet:7053 \
  --ca-file     $O/usuarios/Admin@cefet/tls/ca.crt \
  --client-cert $O/usuarios/Admin@cefet/tls/client.crt \
  --client-key  $O/usuarios/Admin@cefet/tls/client.key
```

- **`--ca-file`:** para confiar no TLS do orderer.
- **`--client-cert` e `--client-key`:** o certificado de cliente do `Admin@cefet`, exigido na porta 7053.
- **Resposta esperada:** `"channels": null`. O orderer está no ar e não atende nenhum canal.

## `projeto/1-organizacoes.sh lista-espera`

Nos comandos abaixo, a organização é a CET-RJ (`cetrj`, porta da CA 7054). A CET-SP (`cetsp`, 8054) e o SNT (`snt`, 11054) recebem os mesmos comandos, com os seus nomes e portas.

**Passo 1/5: nomes no `/etc/hosts`.**

```bash
echo "192.168.56.10 ca.cetrj peer0.cetrj ca.cetsp peer0.cetsp ca.snt peer0.snt" | sudo tee -a /etc/hosts
```

**Passo 2/5: configuração da CA de cada organização.** Igual à do CEFET, com os valores da linha da organização no `.conf`. Para a CET-RJ: `$P/organizacoes/cetrj/ca/fabric-ca-server-config.yaml`, porta 7054, operações 17054, `ca-cetrj`, `O: CET-RJ`.

**Passo 3/5: Docker Compose do projeto.** Grava `$P/compose/lista-espera.yaml` (função `gravar_compose_projeto`), com:

- **`name: lista-espera`:** os volumes ficam `lista-espera_peer0.cetrj` e assim por diante.
- **Rede `rede-cefet` como externa:** o projeto entra na rede Docker do CEFET, onde está o orderer. Não cria uma rede própria.
- **Por organização, três contêineres:**
  - **`ca.cetrj`:** a CA, como a do CEFET;
  - **`couchdb.cetrj`:** o banco de estado do peer, com a porta publicada só em `127.0.0.1:5984`, ou seja, só a própria máquina acessa. Sem porta no `.conf`, não há CouchDB e o peer usa o LevelDB, que fica dentro dele;
  - **`peer0.cetrj`:** o peer. As variáveis principais:

    | Variável | Valor | Para quê |
    |---|---|---|
    | `CORE_PEER_ID` | `peer0.cetrj` | Nome do peer; aparece no nome do contêiner do chaincode |
    | `CORE_PEER_ADDRESS`, `..._LISTENADDRESS` | `peer0.cetrj:7051` | Porta do peer |
    | `CORE_PEER_CHAINCODEADDRESS`, `..._CHAINCODELISTENADDRESS` | `peer0.cetrj:7052` | Porta onde o chaincode se liga ao peer (a do peer mais um) |
    | `CORE_PEER_GOSSIP_BOOTSTRAP`, `..._EXTERNALENDPOINT` | `peer0.cetrj:7051` | Endereço que o peer anuncia aos peers das outras organizações |
    | `CORE_PEER_LOCALMSPID` | `CetRjMSP` | Organização do peer |
    | `CORE_PEER_TLS_*` | `server.crt`, `server.key`, `ca.crt` | TLS |
    | `CORE_OPERATIONS_LISTENADDRESS` | `0.0.0.0:9444` | `/healthz` e métricas |
    | `CORE_LEDGER_STATE_STATEDATABASE` e `..._COUCHDBCONFIG_*` | `CouchDB`, `couchdb.cetrj:5984`, usuário e senha | Banco de estado |
    | `CORE_VM_ENDPOINT` | `unix:///host/var/run/docker.sock` | O peer cria o contêiner do chaincode pelo Docker da máquina |
    | `CORE_VM_DOCKER_HOSTCONFIG_NETWORKMODE` | `rede-cefet` | O contêiner do chaincode entra na mesma rede, para achar o peer |
    | `CORE_CHAINCODE_EXECUTETIMEOUT` | `300s` | Tempo máximo de uma chamada ao chaincode; a primeira chamada pode demorar |

**Passo 4/5: ligar as CAs.**

```bash
docker compose -f $P/compose/lista-espera.yaml up -d ca.cetrj ca.cetsp ca.snt
curl -s http://localhost:17054/healthz      # e 18054, 21054
```

**Passo 5/5: identidades de cada organização.**

```bash
O=$P/organizacoes/cetrj
NOMES="C=BR,ST=Rio de Janeiro,L=Rio de Janeiro,O=CET-RJ"

# registrador e MSP da organização, como no CEFET
export FABRIC_CA_CLIENT_HOME=$O/registrador
fabric-ca-client enroll -u https://registrador:<senha do registrador>@ca.cetrj:7054 \
  --caname ca-cetrj --tls.certfiles $O/ca/ca-cert.pem
# cópia do certificado raiz para $O/msp/cacerts e $O/msp/tlscacerts, e o $O/msp/config.yaml

# cadastros
fabric-ca-client register --id.name peer0.cetrj --id.secret <senha das identidades> --id.type peer \
  --caname ca-cetrj --tls.certfiles $O/ca/ca-cert.pem
fabric-ca-client register --id.name admin.cetrj --id.secret <senha das identidades> --id.type admin \
  --caname ca-cetrj --tls.certfiles $O/ca/ca-cert.pem
fabric-ca-client register --id.name user1.cetrj --id.secret <senha das identidades> --id.type client \
  --caname ca-cetrj --tls.certfiles $O/ca/ca-cert.pem

# peer: identidade e TLS de servidor
fabric-ca-client enroll -u https://peer0.cetrj:<senha das identidades>@ca.cetrj:7054 \
  -M $O/peers/peer0.cetrj/msp --caname ca-cetrj --tls.certfiles $O/ca/ca-cert.pem --csr.names "$NOMES"
fabric-ca-client enroll -u https://peer0.cetrj:<senha das identidades>@ca.cetrj:7054 \
  -M $O/peers/peer0.cetrj/tls --enrollment.profile tls --csr.hosts peer0.cetrj,localhost \
  --caname ca-cetrj --tls.certfiles $O/ca/ca-cert.pem --csr.names "$NOMES"
# cópias para ca.crt, server.crt e server.key, como no orderer

# administrador e usuário: só identidade
fabric-ca-client enroll -u https://admin.cetrj:<senha das identidades>@ca.cetrj:7054 \
  -M $O/usuarios/Admin@cetrj/msp --caname ca-cetrj --tls.certfiles $O/ca/ca-cert.pem --csr.names "$NOMES"
fabric-ca-client enroll -u https://user1.cetrj:<senha das identidades>@ca.cetrj:7054 \
  -M $O/usuarios/User1@cetrj/msp --caname ca-cetrj --tls.certfiles $O/ca/ca-cert.pem --csr.names "$NOMES"

openssl verify -CAfile $O/ca/ca-cert.pem \
  $O/peers/peer0.cetrj/msp/signcerts/cert.pem $O/peers/peer0.cetrj/tls/server.crt \
  $O/usuarios/Admin@cetrj/msp/signcerts/cert.pem $O/usuarios/User1@cetrj/msp/signcerts/cert.pem
```

- **Três identidades, papéis diferentes:**
  - **`peer0` (tipo `peer`):** o peer, que guarda o livro-razão e endossa as transações;
  - **`Admin` (tipo `admin`):** põe o peer no canal, instala e aprova o chaincode;
  - **`User1` (tipo `client`):** grava e consulta pelo chaincode. É o que a aplicação usa: se a chave dele vazar, não dá para mudar a configuração do canal nem o chaincode.
- **Sem TLS para o administrador e o usuário:** o peer não pede certificado de cliente, então basta o `ca.crt` do peer para confiar nele.

## `projeto/2-canal.sh lista-espera`

**Passo 1/4: conferências.**

```bash
curl -s http://localhost:9443/healthz           # orderer do CEFET no ar
ls $P/organizacoes/*/msp/config.yaml            # MSP de cada organização pronto
osnadmin channel list --channelID lista-espera $OSNADMIN    # o canal já existe? ($OSNADMIN no passo 4/4)
```

**Canal que já existe** (`Status: 200` no último comando): os passos 2 e 3 não gravam nada, porque um bloco 0 gerado de novo seria diferente do que está no orderer. Se o arquivo do bloco 0 faltar, o script busca no orderer, como o `Admin@cefet`:

```bash
export CORE_PEER_TLS_ENABLED=true
export CORE_PEER_LOCALMSPID=CefetMSP
export CORE_PEER_MSPCONFIGPATH=$O/usuarios/Admin@cefet/msp

peer channel fetch oldest $P/canal/lista-espera.block -c lista-espera \
  -o orderer.cefet:7050 --tls --cafile $O/orderers/orderer.cefet/tls/ca.crt
```

- **`oldest`:** o bloco mais antigo do canal, o 0. É igual, byte a byte, ao que o `configtxgen` gerou quando o canal foi criado.
- **O `Admin@cefet` pode ler:** o CEFET é a organização do orderer, que guarda os blocos de todos os canais.

**Passo 2/4: `configtx.yaml`.** Grava `$P/configtx/configtx.yaml`. É dele que sai a configuração do canal. Partes:

- **`Organizations`:**
  - **`CefetMSP`:** MSP em `$O/msp`, endereço do orderer `orderer.cefet:7050`;
  - **cada organização do projeto** (função `configtx_org`): MSP em `$P/organizacoes/<org>/msp`, o peer âncora (`peer0.<org>` e a porta) e quatro políticas:

    | Política | Regra | Quem |
    |---|---|---|
    | `Readers` | `OR('CetRjMSP.admin', 'CetRjMSP.peer', 'CetRjMSP.client')` | Lê os blocos |
    | `Writers` | `OR('CetRjMSP.admin', 'CetRjMSP.client')` | Envia transações |
    | `Admins` | `OR('CetRjMSP.admin')` | Administra a organização no canal |
    | `Endorsement` | `OR('CetRjMSP.peer')` | Endossa em nome da organização |

  - **peer âncora:** é o peer que os peers das outras organizações procuram primeiro, para se descobrirem (gossip). Ele já vai no bloco 0, então não é preciso uma transação depois para anunciá-lo.
- **`Capabilities`:** `V2_0` no canal e no orderer, `V2_5` na aplicação. Todos os peers e o orderer são 2.5.
- **`Application`:** as políticas do canal. As principais:
  - **`Admins`:** `MAJORITY Admins`, ou seja, mudar o canal exige a maioria dos administradores;
  - **`LifecycleEndorsement`:** `MAJORITY Endorsement`, ou seja, confirmar um chaincode exige a aprovação da maioria das organizações (2 de 3 no `lista-espera`);
  - **`Endorsement`:** `MAJORITY Endorsement`, a política padrão de endosso dos chaincodes que não definem a sua.
- **`Orderer`:**
  - **`OrdererType: etcdraft`:** consenso Raft;
  - **`Consenters`:** um nó só, o `orderer.cefet:7050`, com o certificado de TLS dele;
  - **`BatchTimeout: 2s` e `MaxMessageCount: 10`:** o bloco fecha a cada 2 segundos ou a cada 10 transações, o que vier primeiro (`LOTE_TEMPO` e `LOTE_MAX_TRANSACOES` no `.conf`).
- **`Profiles: Canal`:** junta tudo. O CEFET fica na parte do orderer; as organizações do projeto, na parte da aplicação. Por isso o CEFET ordena os blocos, mas não lê nem grava no canal pelo chaincode.

**Passo 3/4: bloco 0 do canal.**

```bash
configtxgen -configPath $P/configtx -profile Canal -channelID lista-espera \
  -outputBlock $P/canal/lista-espera.block
```

- **`configtxgen`:** lê o `configtx.yaml` e gera o bloco 0, que tem a configuração inteira do canal.
- **`-profile Canal`:** o perfil do `configtx.yaml`.
- **`-channelID`:** o nome do canal.

**Passo 4/4: ativar o canal no orderer.**

```bash
OSNADMIN="-o orderer.cefet:7053 --ca-file $O/usuarios/Admin@cefet/tls/ca.crt \
  --client-cert $O/usuarios/Admin@cefet/tls/client.crt --client-key $O/usuarios/Admin@cefet/tls/client.key"

osnadmin channel list --channelID lista-espera $OSNADMIN    # 404: o orderer ainda não atende o canal

docker run --rm -v rede-cefet_orderer.cefet:/dados node:22-slim \
  rm -rf /dados/etcdraft/wal/lista-espera /dados/etcdraft/snapshot/lista-espera

osnadmin channel join --channelID lista-espera --config-block $P/canal/lista-espera.block $OSNADMIN
osnadmin channel list $OSNADMIN
```

- **`docker run ... rm -rf`:** apaga o registro do Raft que tenha sobrado de um canal antigo com o mesmo nome (ver "Problemas conhecidos" no README). Num canal novo, não há o que apagar.
- **`osnadmin channel join`:** entrega o bloco 0 ao orderer. Como o orderer está na lista de `Consenters`, ele passa a ordenar o canal (`"consensusRelation": "consenter"`, `"status": "active"`, `"height": 1`).

## `projeto/3-peers.sh lista-espera`

**Passo 1/3: ligar os bancos e os peers.**

```bash
docker compose -f $P/compose/lista-espera.yaml up -d
curl -s http://localhost:9444/healthz      # e 9445, 9446
```

- **`up -d` sem nome de serviço:** liga tudo o que ainda não está no ar. As CAs, já ligadas, continuam como estão.

**Passo 2/3: cada peer entra no canal.** O comando `peer` age como a identidade que as variáveis `CORE_PEER_*` indicam. Para o `Admin@cetrj`:

```bash
export CORE_PEER_TLS_ENABLED=true
export CORE_PEER_LOCALMSPID=CetRjMSP
export CORE_PEER_ADDRESS=peer0.cetrj:7051
export CORE_PEER_MSPCONFIGPATH=$P/organizacoes/cetrj/usuarios/Admin@cetrj/msp
export CORE_PEER_TLS_ROOTCERT_FILE=$P/organizacoes/cetrj/peers/peer0.cetrj/tls/ca.crt

peer channel list                                   # o canal ainda não aparece
peer channel join -b $P/canal/lista-espera.block
```

- **Antes do `join`,** o script repete o `peer channel list` a cada 2 segundos, por até 2 minutos, até o peer responder (função `esperar_peer`). O `/healthz` do passo 1 responde antes de o peer abrir a porta 7051: com CouchDB, o peer só abre a porta depois de conseguir falar com o banco, e um CouchDB que acabou de ligar demora alguns segundos.

| Variável | Para quê |
|---|---|
| `CORE_PEER_LOCALMSPID` | Organização de quem assina |
| `CORE_PEER_ADDRESS` | Peer com quem o comando fala |
| `CORE_PEER_MSPCONFIGPATH` | Certificado e chave de quem assina (aqui, o administrador) |
| `CORE_PEER_TLS_ROOTCERT_FILE` | Certificado da CA, para confiar no TLS do peer |

- **Só o administrador da organização** pode pôr o peer dela no canal. Com o `User1` o peer recusa.
- **Depois do `join`:** o peer pede ao orderer os blocos do canal e passa a guardá-los.

O mesmo para o `Admin@cetsp` (`CetSpMSP`, `peer0.cetsp:9051`) e o `Admin@snt` (`SntMSP`, `peer0.snt:11051`).

**Passo 3/3: altura e hash em cada peer.**

```bash
peer channel getinfo -c lista-espera
```

Os três peers têm que mostrar a mesma altura e o mesmo hash do último bloco. O script repete o `getinfo` a cada 2 segundos, por até 2 minutos, até as alturas ficarem iguais. Isso importa para um peer que entra num canal antigo (`adicionar-organizacao.sh`): ele recebe os blocos do orderer aos poucos. Se as alturas não ficarem iguais nesse tempo, o script avisa e pede para rodar de novo mais tarde.

## `projeto/4-chaincode.sh lista-espera`

Os comandos `peer` usam o `Admin` de cada organização, como no script anterior.

**Passo 1/6: compilar (TypeScript).**

```bash
docker run --rm -u $(id -u):$(id -g) -e HOME=/tmp -e NPM_CONFIG_UPDATE_NOTIFIER=false -v <repositório>/chaincode/movimentacao:/cc -w /cc node:22-slim \
  sh -c 'npm ci && npm test && npm run build'
```

- **`docker run --rm ... node:22-slim`:** roda os comandos num contêiner Node.js 22, apagado no fim. A máquina da rede não precisa de Node.js.
- **`-u $(id -u):$(id -g)`:** os arquivos criados (`node_modules`, `dist`) ficam com o seu usuário, e não com o root.
- **`-v ...:/cc -w /cc`:** a pasta do chaincode aparece dentro do contêiner em `/cc`, e os comandos rodam nela.
- **Os três comandos:**
  - **`npm ci`:** instala as dependências exatas do `package-lock.json`;
  - **`npm test`:** roda os testes; se algum falhar, o script para;
  - **`npm run build`:** compila o TypeScript para JavaScript, em `dist/`.
- **Na tela:** o script mostra só o resumo dos testes (`# tests`, `# pass`, `# fail`).
- **Em JavaScript:** este passo não roda nada.

**Passo 2/6: empacotar.**

```bash
peer lifecycle chaincode package $P/chaincode/movimentacao.tar.gz \
  --path <repositório>/chaincode/movimentacao --lang node --label movimentacao
peer lifecycle chaincode calculatepackageid $P/chaincode/movimentacao.tar.gz
```

- **`package`:** junta o código num `.tar.gz`, com um `metadata.json` (linguagem, caminho e rótulo).
- **`--label`:** o rótulo, o nome do chaincode.
- **`calculatepackageid`:** mostra o package ID, `movimentacao:<hash do pacote>`.
- **Quando o hash muda:** qualquer mudança no código muda o hash, e o mesmo acontece se a pasta do código mudar de lugar (o caminho vai no `metadata.json`).
- **Versão:** o script usa os 12 primeiros caracteres do hash como versão do chaincode (por exemplo, `8d2d52f5a4af`). Assim, versão e código andam juntos.

**Passo 3/6: instalar em cada peer.** Como o `Admin` de cada organização:

```bash
peer lifecycle chaincode queryinstalled           # o package ID ainda não aparece
peer lifecycle chaincode install $P/chaincode/movimentacao.tar.gz
```

- **`install`:** o peer recebe o pacote e monta a imagem do chaincode a partir da `fabric-nodeenv` (`npm install` e o código). Por isso a instalação demora mais que os outros comandos.

Depois das instalações, a limpeza:

```bash
docker rm $(docker ps -aq --filter status=created --filter ancestor=hyperledger/fabric-nodeenv:2.5)
```

- **Por quê:** o peer 2.5.16 monta a imagem sem apagar os contêineres intermediários da montagem. Sobram dois por imagem, dos passos `LABEL` e `ENV` do Dockerfile que o peer gera, parados (status `Created`) e com nomes aleatórios.
- **`--filter status=created`:** só contêineres que nunca foram ligados.
- **`--filter ancestor=...`:** só os que vêm da imagem `fabric-nodeenv`, ou seja, da montagem de um chaincode.

**Passo 4/6: aprovar em cada organização.**

```bash
peer lifecycle chaincode querycommitted --channelID lista-espera --name movimentacao --output json
```

- **Sem definição no canal:** a sequência nova é 1.
- **Com definição:** a nova é a atual mais um, a não ser que todas as organizações já tenham aprovado este mesmo package ID (`peer lifecycle chaincode queryapproved`) e a política de endosso do `.conf` seja a mesma da última definição confirmada. Nesse caso não há nada a fazer.
- **A política da última definição** fica em `$P/chaincode/movimentacao.politica`, gravado no fim do script. É por ele que o script percebe que a `POLITICA_ENDOSSO` mudou.
- **Organização nova no canal:** ela ainda não aprovou nada, então o `queryapproved` dela não tem o package ID, e todas aprovam de novo na sequência seguinte.

Como o `Admin` de cada organização:

```bash
peer lifecycle chaincode approveformyorg -o orderer.cefet:7050 --tls --cafile $O/orderers/orderer.cefet/tls/ca.crt \
  --channelID lista-espera --name movimentacao --version 8d2d52f5a4af --sequence 1 \
  --package-id movimentacao:8d2d52f5a4af... \
  --signature-policy "AND('SntMSP.peer',OR('CetRjMSP.peer','CetSpMSP.peer'))"
```

| Opção | Para quê |
|---|---|
| `-o`, `--tls`, `--cafile` | A aprovação é uma transação: vai ao orderer, por TLS |
| `--channelID`, `--name` | Canal e nome do chaincode |
| `--version` | Versão (informativa) |
| `--sequence` | Número da definição: 1 na primeira, mais um a cada atualização |
| `--package-id` | Pacote que o peer desta organização vai rodar |
| `--signature-policy` | Política de endosso do chaincode, do `.conf`. Sem ela, vale a política `Endorsement` do canal |

- **A política do `lista-espera`:** toda gravação precisa do endosso do peer do SNT e do peer de uma das CETs.

**Passo 5/6: confirmar no canal.**

```bash
peer lifecycle chaincode checkcommitreadiness --channelID lista-espera --name movimentacao \
  --version 8d2d52f5a4af --sequence 1 \
  --signature-policy "AND('SntMSP.peer',OR('CetRjMSP.peer','CetSpMSP.peer'))" --output json
```

- **`checkcommitreadiness`:** mostra quais organizações já aprovaram esta definição. O script espera até todas mostrarem `true`.

```bash
peer lifecycle chaincode commit -o orderer.cefet:7050 --tls --cafile $O/orderers/orderer.cefet/tls/ca.crt \
  --channelID lista-espera --name movimentacao --version 8d2d52f5a4af --sequence 1 \
  --signature-policy "AND('SntMSP.peer',OR('CetRjMSP.peer','CetSpMSP.peer'))" \
  --peerAddresses peer0.cetrj:7051 --tlsRootCertFiles $P/organizacoes/cetrj/peers/peer0.cetrj/tls/ca.crt \
  --peerAddresses peer0.cetsp:9051 --tlsRootCertFiles $P/organizacoes/cetsp/peers/peer0.cetsp/tls/ca.crt \
  --peerAddresses peer0.snt:11051  --tlsRootCertFiles $P/organizacoes/snt/peers/peer0.snt/tls/ca.crt
```

- **`commit`:** confirma a definição no canal. Precisa do endosso da maioria das organizações (`LifecycleEndorsement`), por isso vai aos três peers.
- **Depois do commit:**
  - cada peer que tem o pacote instalado liga o contêiner do chaincode (`dev-peer0.cetrj-movimentacao-...` e os outros dois);
  - se o pacote tiver índices em `META-INF/statedb/couchdb/indexes`, cada peer os cria no seu CouchDB. O `movimentacao` tem um, usado pela consulta da lista numa data.

**Passo 6/6: definição que vale no canal.**

```bash
peer lifecycle chaincode querycommitted --channelID lista-espera --name movimentacao
```

Esperado: `Version: 8d2d52f5a4af, Sequence: 1` e `Approvals: [CetRjMSP: true, CetSpMSP: true, SntMSP: true]`.

## `projeto/exportar-certificados.sh lista-espera`

Nos comandos abaixo, a organização é a CET-RJ. A CET-SP e o SNT recebem os mesmos.

**Passo 1/3: User1 e certificado de TLS do peer de cada organização.** Numa pasta temporária, só o que a aplicação precisa:

```bash
T=$(mktemp -d)
mkdir -p $T/organizacoes/cetrj/usuarios/User1@cetrj/msp/{signcerts,keystore} $T/organizacoes/cetrj/peers/peer0.cetrj/tls
cp $P/organizacoes/cetrj/usuarios/User1@cetrj/msp/signcerts/* $T/organizacoes/cetrj/usuarios/User1@cetrj/msp/signcerts/
cp $P/organizacoes/cetrj/usuarios/User1@cetrj/msp/keystore/*  $T/organizacoes/cetrj/usuarios/User1@cetrj/msp/keystore/
cp $P/organizacoes/cetrj/peers/peer0.cetrj/tls/ca.crt          $T/organizacoes/cetrj/peers/peer0.cetrj/tls/
```

- **O que não vai:** o `Admin`, o certificado e a chave do peer, a CA e o registrador. Só o `User1`, que grava e consulta pelo chaincode, e o `ca.crt`, que serve para confiar no TLS do peer.
- **Mesma estrutura de pastas:** a aplicação acha os arquivos nos mesmos caminhos que eles têm na máquina da rede.

**Passo 2/3: gravar o arquivo.**

```bash
chmod -R go-rwx $T/organizacoes
tar -czf $P/aplicacao-lista-espera.tar.gz -C $T organizacoes
chmod 600 $P/aplicacao-lista-espera.tar.gz
tar -tzf $P/aplicacao-lista-espera.tar.gz
```

- **`chmod`:** o arquivo leva chaves privadas, então só o dono lê.
- **`-C $T organizacoes`:** dentro do arquivo, os caminhos começam em `organizacoes/`. Aberto em `~/projetos/lista-espera`, ele recria `~/projetos/lista-espera/organizacoes/...`.

**Passo 3/3:** mostra os endereços dos peers (`peer0.cetrj:7051`, `peer0.cetsp:9051`, `peer0.snt:11051`), os MSP, o canal e o chaincode, que a aplicação precisa configurar. Não roda nenhum comando.

## `projeto/identidade.sh lista-espera cetrj User1`

Não muda nada na rede. Só escreve na tela os `export` do `usar_identidade` (como no `3-peers.sh`), agora com o `User1`, e mais três variáveis:

```bash
export ORDERER_CA=$O/orderers/orderer.cefet/tls/ca.crt    # para falar com o orderer por TLS
export P=~/projetos/lista-espera
export CANAL=lista-espera
```

Com `eval "$(...)"`, o terminal atual passa a usar esses valores.

## `projeto/adicionar-organizacao.sh lista-espera cetmg`

Exemplo: uma organização nova, a CET-MG, entrando no `lista-espera`. Antes deste script: a linha da CET-MG em `ORGANIZACOES`, no `lista-espera.conf`, e o `1-organizacoes.sh lista-espera`, que liga a `ca.cetmg` e emite os certificados da CET-MG (as outras organizações são puladas). Nos comandos abaixo, `D` é a pasta de registro desta mudança.

**Passo 1/4: conferências.**

```bash
curl -s http://localhost:9443/healthz                          # orderer no ar
osnadmin channel list --channelID lista-espera $OSNADMIN       # Status: 200, o canal está ativo
ls $P/organizacoes/cetmg/msp/config.yaml                       # MSP da CET-MG pronto
```

**Passo 2/4: configuração atual do canal.** Como o `Admin@cefet` (as mesmas variáveis do "canal que já existe" do `2-canal.sh`):

```bash
D=$P/canal/mudancas/2026-11-20_143000_entrada_cetmg

peer channel fetch config bloco.pb -c lista-espera \
  -o orderer.cefet:7050 --tls --cafile $O/orderers/orderer.cefet/tls/ca.crt
configtxlator proto_decode --input bloco.pb --type common.Block \
  | jq '.data.data[0].payload.data.config' > $D/config-antes.json
jq -r '.channel_group.groups.Application.groups | keys[]' $D/config-antes.json
```

- **`fetch config`:** pede ao orderer o último bloco de configuração do canal.
- **`proto_decode`:** os blocos são binários (protobuf); o `configtxlator` traduz para JSON. O `jq` separa a configuração.
- **O último `jq`:** lista as organizações do canal (`CetRjMSP`, `CetSpMSP` e `SntMSP`). Se a `CetMgMSP` já estiver nela, o script para aqui: não há o que mudar.

**Passo 3/4: configuração nova, com a `CetMgMSP`.**

```bash
# $D/configtx/configtx.yaml só com a CET-MG, escrito pela função configtx_org
configtxgen -configPath $D/configtx -printOrg CetMgMSP > $D/CetMgMSP.json

jq --arg msp CetMgMSP --arg host peer0.cetmg --argjson porta 10051 --slurpfile org $D/CetMgMSP.json \
  '.channel_group.groups.Application.groups[$msp] = ($org[0]
     | .values.AnchorPeers = {mod_policy: "Admins", value: {anchor_peers: [{host: $host, port: $porta}]}, version: "0"})' \
  $D/config-antes.json > $D/config-depois.json
```

- **`-printOrg`:** escreve em JSON a definição da organização: o MSP (certificado raiz e NodeOUs) e as quatro políticas, as mesmas das outras organizações.
- **Peer âncora:** o `-printOrg` não escreve o peer âncora; o `jq` acrescenta, no mesmo formato das outras organizações.
- **A configuração nova** é a atual com mais um grupo dentro de `Application`.

**Passo 4/4: assinaturas e envio** (função `atualizar_canal`).

```bash
configtxlator proto_encode --input $D/config-antes.json --type common.Config --output antes.pb
configtxlator proto_encode --input $D/config-depois.json --type common.Config --output depois.pb
configtxlator compute_update --channel_id lista-espera --original antes.pb --updated depois.pb --output mudanca.pb
configtxlator proto_decode --input mudanca.pb --type common.ConfigUpdate --output $D/mudanca.json

jq -n --slurpfile m $D/mudanca.json \
  '{payload: {header: {channel_header: {channel_id: "lista-espera", type: 2}}, data: {config_update: $m[0]}}}' \
  > envelope.json
configtxlator proto_encode --input envelope.json --type common.Envelope --output $D/envelope.pb
```

- **`compute_update`:** compara as duas configurações e escreve só a diferença: o `read_set` (as versões que o pedido espera encontrar no canal) e o `write_set` (o que muda).
- **Envelope com `type: 2`:** é o tipo `CONFIG_UPDATE`, o pedido de mudança de configuração.

O canal tem 3 organizações, e a regra `MAJORITY Admins` pede 2 assinaturas. Como o `Admin@cetrj` (variáveis do `usar_identidade`, como no `3-peers.sh`):

```bash
peer channel signconfigtx -f $D/envelope.pb
```

Como o `Admin@cetsp`:

```bash
peer channel update -f $D/envelope.pb -c lista-espera \
  -o orderer.cefet:7050 --tls --cafile $O/orderers/orderer.cefet/tls/ca.crt
```

- **`signconfigtx`:** acrescenta ao arquivo a assinatura do administrador.
- **`update`:** acrescenta a assinatura de quem envia e entrega o pedido ao orderer. O orderer confere se as assinaturas cumprem a regra e grava um bloco só com a configuração nova.

Depois, o script busca de novo a configuração (como no passo 2) até a `CetMgMSP` aparecer, e mostra quem assinou, lendo o bloco da mudança:

```bash
configtxlator proto_decode --input bloco.pb --type common.Block \
  | jq -r '.data.data[0].payload.data.last_update.payload.data.signatures[].signature_header.creator.mspid'
```

**Depois deste script:**
- **`3-peers.sh lista-espera`:** liga o `couchdb.cetmg` e o `peer0.cetmg`. O peer entra com o bloco 0 de sempre (`$P/canal/lista-espera.block`), que ainda não tem a CET-MG, e recebe do orderer os blocos seguintes, inclusive o da mudança.
- **`4-chaincode.sh lista-espera`:** instala o pacote no `peer0.cetmg` e as quatro organizações aprovam a definição na sequência seguinte.

## `projeto/remover-organizacao.sh lista-espera cetmg`

Exemplo: a CET-MG, que entrou com o script anterior, sai do `lista-espera`.

**Passo 1/5: conferências e confirmação.**
- a CET-MG não pode ser a única organização do projeto;
- a `POLITICA_ENDOSSO` não pode citar `'CetMgMSP.`;
- orderer no ar e canal ativo, como no `adicionar-organizacao.sh`;
- pede para digitar `cetmg`.

**Passo 2/5: configuração do canal sem a `CetMgMSP`.** Busca a configuração, como no `adicionar-organizacao.sh`, tira a organização e faz a mudança com a função `atualizar_canal`:

```bash
jq 'del(.channel_group.groups.Application.groups.CetMgMSP)' $D/config-antes.json > $D/config-depois.json
```

- **Assinaturas:** com 4 organizações no canal, a regra pede 3. O `Admin@cetrj` e o `Admin@cetsp` assinam com `signconfigtx`, e o `Admin@snt` assina e envia com `update`.
- **A organização que sai** fica por último na fila: só assinaria se faltasse assinatura (num canal de duas organizações, as duas assinam).

**Passo 3/5: derrubar os contêineres da CET-MG.**

```bash
docker rm -f peer0.cetmg couchdb.cetmg ca.cetmg
docker volume rm lista-espera_peer0.cetmg
docker rm -f $(docker ps -aq --filter name=dev-peer0.cetmg-)
docker rmi $(docker images --filter 'reference=dev-peer0.cetmg-*' --format '{{.Repository}}:{{.Tag}}')
```

- **`docker volume rm`:** o volume guarda a cópia do livro-razão do `peer0.cetmg`. O Compose põe o nome do projeto na frente do nome do volume.
- **Os contêineres das outras organizações** não são tocados.

**Passo 4/5: apagar a pasta da CET-MG.**

```bash
sudo rm -rf $P/organizacoes/cetmg
```

**Passo 5/5: tirar a linha do `.conf` e gravar o Compose de novo.**
- o `.conf` antigo é copiado para a pasta de registro (`$D/lista-espera.conf.antes`);
- a linha `"cetmg|CetMgMSP|..."` sai do `rede/listagem-projetos/lista-espera.conf` (com o `awk`);
- o Compose do projeto é gravado de novo (função `gravar_compose_projeto`), sem a CET-MG. Assim, um `3-peers.sh` depois não liga os contêineres dela de novo.

## `projeto/remover.sh lista-espera`

**Passo 1/4:** pede para digitar o nome do projeto.

**Passo 2/4: o orderer deixa de atender o canal.**

```bash
osnadmin channel remove --channelID lista-espera $OSNADMIN
docker run --rm -v rede-cefet_orderer.cefet:/dados node:22-slim \
  rm -rf /dados/etcdraft/wal/lista-espera /dados/etcdraft/snapshot/lista-espera
```

- **`channel remove`:** o orderer para de atender o canal e apaga os blocos dele.
- **`docker run ... rm -rf`:** apaga o registro do Raft do canal, que o orderer não apaga sozinho. Sem isso, um canal novo com o mesmo nome faria o orderer parar.

**Passo 3/4: derrubar os contêineres.**

```bash
docker compose -f $P/compose/lista-espera.yaml down -v
docker rm -f $(docker ps -aq --filter name=dev-peer0.cetrj-)
docker rmi $(docker images --filter 'reference=dev-peer0.cetrj-*' --format '{{.Repository}}:{{.Tag}}')
docker rm $(docker ps -aq --filter status=created --filter ancestor=hyperledger/fabric-nodeenv:2.5)
```

- **`down -v`:** para e apaga os contêineres e os volumes do projeto (os blocos guardados pelos peers e os bancos).
- **`docker rm` e `docker rmi`:** apagam os contêineres e as imagens do chaincode, que o peer criou fora do Compose. O mesmo para `cetsp` e `snt`.
- **O último `docker rm`:** apaga as sobras da montagem das imagens do chaincode, como no `4-chaincode.sh`.

**Passo 4/4: apagar a pasta.**

```bash
sudo rm -rf ~/projetos/lista-espera
```

- **`sudo`:** alguns arquivos dessa pasta foram criados pelos contêineres, como root.

## `cefet/remover.sh`

```bash
osnadmin channel list $OSNADMIN                      # a lista de canais tem que estar vazia
docker compose -f ~/rede-cefet/compose/rede-cefet.yaml down -v
sudo rm -rf ~/rede-cefet
```

- **Antes:** confere se o orderer ainda atende algum canal; se atender, para e pede para remover os projetos antes.
- **Confirmação:** pede para digitar `APAGAR`.
- **`down -v`:** apaga a CA, o orderer e o volume com os blocos.
- **`rm -rf ~/rede-cefet`:** apaga os certificados e as chaves do CEFET.
- **Os programas e as imagens do Fabric continuam** na máquina.
