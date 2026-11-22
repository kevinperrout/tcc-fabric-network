# Rede Fabric do CEFET: scripts

Esta pasta sobe uma rede Hyperledger Fabric 2.5 em duas partes:

- **Rede do CEFET:** uma CA e um orderer, sem nenhum canal. Sobe uma vez em cada máquina e fica disponível para todos os projetos.
- **Projetos:** cada projeto (o trabalho de um aluno ou de um grupo) tem as suas organizações, o seu canal e o seu chaincode, e usa o orderer do CEFET. Cada projeto é descrito por um arquivo em `listagem-projetos/`.

O projeto deste trabalho é o `lista-espera`. O `exemplo` mostra um segundo projeto rodando na mesma rede, sem enxergar o primeiro.

Os comandos que cada script roda, passo a passo e explicados, estão em [COMANDOS.md](COMANDOS.md).

## Camadas

```text
Camada 3  projetos      lista-espera: CET-RJ, CET-SP e SNT, canal lista-espera, chaincode movimentacao
                        exemplo: uma organização, canal exemplo, chaincode registro
Camada 2  orderer       orderer.cefet: ordena as transações e monta os blocos de todos os canais
Camada 1  organização   CEFET: a ca.cefet emite os certificados do orderer e do administrador do CEFET
Camada 0  máquina       Docker, programas e imagens do Fabric
```

- **Organização CEFET:** é a dona do orderer. Ela não participa dos canais dos projetos como membro da aplicação; só ordena os blocos.
- **Isolamento:** o orderer atende vários canais, mas cada canal só aceita as organizações que estão na configuração dele. Uma organização de um projeto não lê os blocos do canal de outro projeto.

## O que tem nesta pasta

```text
rede/
├── README.md                    este arquivo
├── COMANDOS.md                  os comandos de cada script, explicados
├── funcoes.sh                   funções usadas por todos os scripts (não é rodado sozinho)
├── segredos.env.exemplo         modelo do arquivo de senhas (o rede/segredos.env não vai para o Git)
├── cefet/                       rede do CEFET (camadas 0, 1 e 2)
│   ├── cefet.conf               IP, pastas, versões e portas da rede do CEFET
│   ├── 1-preparar-maquina.sh    confere a máquina e baixa os programas e as imagens do Fabric
│   ├── 2-subir-ca.sh            liga a CA do CEFET e emite os certificados do orderer e do administrador
│   ├── 3-subir-orderer.sh       liga o orderer do CEFET, sem canais
│   └── remover.sh               derruba a rede do CEFET e apaga os certificados dela
├── projeto/                     um projeto (camada 3); todos recebem o nome do projeto
│   ├── 1-organizacoes.sh        CAs das organizações e os certificados de peers, administradores e usuários
│   ├── 2-canal.sh               configuração do canal, bloco 0 e canal ativado no orderer do CEFET
│   ├── 3-peers.sh               CouchDB e peers no ar, e cada peer no canal
│   ├── 4-chaincode.sh           compila, empacota, instala, aprova e confirma o chaincode
│   ├── exportar-certificados.sh junta num arquivo o que uma aplicação precisa (User1 e TLS de cada organização)
│   ├── identidade.sh            prepara o terminal para usar o comando peer como uma identidade do projeto
│   ├── adicionar-organizacao.sh coloca uma organização nova num canal que já funciona
│   ├── remover-organizacao.sh   tira uma organização do canal; o canal continua com as outras
│   └── remover.sh               tira o projeto da rede e apaga os certificados dele
├── listagem-projetos/           um arquivo .conf por projeto
│   ├── lista-espera.conf        o projeto deste trabalho
│   └── exemplo.conf             projeto de exemplo, modelo para um projeto novo
└── exemplos/registro/           chaincode do projeto de exemplo (JavaScript)
```

## Antes de começar

1. **Máquina:** Linux (testado no Ubuntu Server 24.04) com:
   - Docker Engine e o plugin Docker Compose, instalados do repositório oficial (https://docs.docker.com/engine/install/);
   - `curl`, `jq`, `git` e `openssl`;
   - o usuário no grupo `docker` (`sudo usermod -aG docker $USER` e entrar de novo);
   - `sudo`, usado só para acrescentar nomes ao `/etc/hosts` e para apagar pastas criadas pelos contêineres.
2. **Senhas:** copie o modelo e troque as senhas.

   ```bash
   cp rede/segredos.env.exemplo rede/segredos.env
   nano rede/segredos.env
   ```

   O `rede/segredos.env` está no `.gitignore` e nunca vai para o Git.
3. **IP da máquina da rede:** o padrão, em `cefet/cefet.conf`, é `192.168.56.10` (ensaio no VirtualBox). Em outra máquina, defina o IP antes de rodar os scripts:

   ```bash
   echo 'export IP_REDE=192.168.64.123' >> ~/.bashrc    # exemplo: máquina da rede no CEFET
   source ~/.bashrc
   ```

   O IP é usado para pôr os nomes da rede (`orderer.cefet`, `peer0.cetrj`...) no `/etc/hosts`.

Os scripts podem ser chamados de qualquer pasta. Os exemplos abaixo partem da raiz do repositório.

## Como usar

### Rede do CEFET: uma vez em cada máquina

```bash
rede/cefet/1-preparar-maquina.sh
rede/cefet/2-subir-ca.sh
rede/cefet/3-subir-orderer.sh
```

No fim, o orderer está no ar e não atende nenhum canal.

### Um projeto

```bash
rede/projeto/1-organizacoes.sh lista-espera
rede/projeto/2-canal.sh lista-espera
rede/projeto/3-peers.sh lista-espera
rede/projeto/4-chaincode.sh lista-espera
```

O mesmo vale para o `exemplo` e para qualquer projeto que tenha um arquivo em `listagem-projetos/`.

- **Parada no primeiro erro:** se algo der errado, o script para e diz o que faltou (por exemplo, qual script rodar antes).
- **Pode rodar de novo:** o que já foi feito é pulado (mensagens "já existe", "já estava"). Isso permite continuar de onde parou.
- **Contêineres voltam sozinhos:** todos têm `restart: unless-stopped`. Depois de reiniciar a máquina, a rede volta sem rodar os scripts de novo.

### Ver os comandos que cada script roda

Com `MOSTRAR_COMANDOS=1`, cada comando aparece antes de rodar, já com os valores do projeto:

```bash
MOSTRAR_COMANDOS=1 rede/projeto/2-canal.sh lista-espera
```

```text
== Passo 3/4: bloco 0 do canal

   $ configtxgen -configPath /home/fabric/projetos/lista-espera/configtx -profile Canal -outputBlock /home/fabric/projetos/lista-espera/canal/lista-espera.block -channelID lista-espera
```

- **Senhas:** aparecem como `***`.
- **Arquivos gravados pelo script** (configuração das CAs, Docker Compose, `configtx.yaml`): aparece o caminho e o `cat` para ver o conteúdo.
- **Explicação de cada comando:** em [COMANDOS.md](COMANDOS.md).

## O arquivo do projeto

Os scripts de `rede/projeto/` não têm nada de um projeto escrito neles. Tudo vem do arquivo do projeto em `listagem-projetos/`, lido pelo nome que se passa ao script (`lista-espera` lê `listagem-projetos/lista-espera.conf`). O do nosso projeto:

```bash
PROJETO=lista-espera
CANAL=lista-espera

ORGANIZACOES=(
  "cetrj|CetRjMSP|7054|17054|7051|9444|5984|Rio de Janeiro|Rio de Janeiro|CET-RJ"
  "cetsp|CetSpMSP|8054|18054|9051|9445|7984|Sao Paulo|Sao Paulo|CET-SP"
  "snt|SntMSP|11054|21054|11051|9446|9984|Distrito Federal|Brasilia|SNT"
)

LOTE_TEMPO=2s
LOTE_MAX_TRANSACOES=10

CHAINCODE=movimentacao
CHAINCODE_PASTA=chaincode/movimentacao
CHAINCODE_LINGUAGEM=typescript
POLITICA_ENDOSSO="AND('SntMSP.peer',OR('CetRjMSP.peer','CetSpMSP.peer'))"
```

- **Quantas organizações:** uma por linha de `ORGANIZACOES`. Os scripts repetem os mesmos passos para cada linha: CA, identidades, CouchDB, peer, entrada no canal e instalação do chaincode. O canal já nasce com todas elas. Para pôr ou tirar uma organização depois que o canal existe, ver [Adicionar ou remover uma organização](#adicionar-ou-remover-uma-organização).
- **Os campos de cada linha,** separados por `|`:

  | Campo | Exemplo | Para quê |
  |---|---|---|
  | nome | `cetrj` | Nome curto: vira `ca.cetrj`, `peer0.cetrj` e o nome das pastas |
  | MSP | `CetRjMSP` | Identificador da organização no canal e nas políticas |
  | porta da CA | `7054` | Pedidos de certificado |
  | porta de operações da CA | `17054` | `/healthz` da CA |
  | porta do peer | `7051` | Transações e consultas. O peer usa também a seguinte (`7052`) para o chaincode |
  | porta de operações do peer | `9444` | `/healthz` e métricas do peer |
  | porta do CouchDB | `5984` | Banco de estado. Vazio: o peer usa o LevelDB, sem CouchDB |
  | estado, cidade e nome | `Rio de Janeiro`, `Rio de Janeiro`, `CET-RJ` | Dados que vão nos certificados |

- **O resto:** `LOTE_TEMPO` e `LOTE_MAX_TRANSACOES` dizem quando o orderer fecha um bloco (o que vier primeiro). As variáveis `CHAINCODE_*` e `POLITICA_ENDOSSO` são explicadas em [Chaincode](#chaincode).
- **O orderer não aparece:** todo projeto usa o do CEFET.

## O que cada script faz

### Rede do CEFET

**`cefet/1-preparar-maquina.sh`**
- **Faz:**
  - confere os programas da máquina;
  - baixa os programas do Fabric 2.5.16 e do Fabric CA 1.5.15 com o script oficial `install-fabric.sh`;
  - baixa as imagens Docker do Fabric, do CouchDB 3.4.2 e do Node.js 22;
  - põe `~/fabric/bin` no caminho dos programas (`~/.bashrc`).
- **Precisa de:** Docker e internet. Não precisa do `segredos.env`.
- **Produz:** `~/fabric/bin`, `~/fabric/config` e as imagens.

**`cefet/2-subir-ca.sh`**
- **Faz:**
  - grava a configuração da CA do CEFET e o Docker Compose da rede do CEFET;
  - liga a `ca.cefet`;
  - cadastra o orderer e o administrador do CEFET;
  - pede à CA os certificados deles: de identidade e de TLS.
- **Precisa de:** o script 1 e o `segredos.env`.
- **Produz:** `~/rede-cefet/` (configuração da CA, Compose, MSP do CEFET, certificados do `orderer.cefet` e do `Admin@cefet`).

**`cefet/3-subir-orderer.sh`**
- **Faz:**
  - liga o `orderer.cefet` sem nenhum canal;
  - mostra a lista de canais, vazia.
- **Precisa de:** o script 2.
- **Produz:** o contêiner `orderer.cefet` e o volume `rede-cefet_orderer.cefet`, onde ficam os blocos de todos os canais.

### Projeto

**`projeto/1-organizacoes.sh <projeto>`**
- **Faz:**
  - grava a configuração da CA de cada organização e o Docker Compose do projeto (CAs, CouchDB e peers);
  - liga as CAs;
  - em cada organização, cadastra e matricula três identidades:
    - o `peer0`, com certificado de TLS de servidor;
    - o administrador (`Admin@<org>`), que instala e aprova o chaincode e põe o peer no canal;
    - o usuário (`User1@<org>`), que a aplicação usa para gravar e consultar.
- **Precisa de:** a rede do CEFET no ar (a rede Docker `rede-cefet`) e o arquivo do projeto em `listagem-projetos/`.
- **Produz:** `~/projetos/<projeto>/organizacoes/` e `~/projetos/<projeto>/compose/<projeto>.yaml`.

**`projeto/2-canal.sh <projeto>`**
- **Faz:**
  - grava o `configtx.yaml` do canal, com:
    - a organização CEFET, dona do orderer;
    - as organizações do projeto, cada uma com o seu peer âncora;
    - as políticas do canal;
    - o orderer do CEFET como único nó do Raft;
  - gera o bloco 0 do canal com o `configtxgen`;
  - ativa o canal no orderer com o `osnadmin`, usando o certificado do `Admin@cefet`.
- **Canal que já existe:** o script não grava o `configtx.yaml` nem gera o bloco 0 de novo. Um bloco 0 gerado de novo seria diferente do que está no orderer, e os peers não conseguiriam entrar no canal com ele. Se o arquivo do bloco 0 faltar, o script busca o bloco no orderer.
- **Precisa de:** o script 1 do projeto e o orderer do CEFET no ar.
- **Produz:** `~/projetos/<projeto>/configtx/configtx.yaml`, `~/projetos/<projeto>/canal/<canal>.block` e o canal ativo no orderer.

**`projeto/3-peers.sh <projeto>`**
- **Faz:**
  - liga os CouchDB e os peers;
  - coloca cada peer no canal, com o administrador da própria organização;
  - espera (até 2 minutos) os peers chegarem à mesma altura e mostra a altura e o hash do canal em cada um, que devem ser iguais.
- **Peer novo num canal antigo:** os peers que já estão no canal não mudam; o peer novo entra com o bloco 0 e recebe do orderer todos os blocos, desde o primeiro.
- **Precisa de:** o script 2 do projeto.
- **Produz:** os contêineres `couchdb.<org>` e `peer0.<org>` e um volume por peer.

**`projeto/4-chaincode.sh <projeto>`**
- **Faz:**
  - em TypeScript, instala as dependências, roda os testes e compila, num contêiner Node.js (não precisa de Node.js na máquina);
  - empacota o código e calcula o package ID;
  - instala o pacote no peer de cada organização;
  - aprova a definição em cada organização, com a política de endosso do projeto;
  - confirma a definição no canal (commit).
- **Versão e sequência:**
  - **versão:** o começo do hash do pacote;
  - **sequência:** a atual mais um.
- **Rodar de novo:** atualiza a definição no canal (sequência seguinte), com a aprovação de todas as organizações, quando:
  - o código mudou (o pacote é outro);
  - a `POLITICA_ENDOSSO` mudou no `.conf`;
  - uma organização nova entrou no canal (ela ainda não aprovou a definição).

  Se nada disso mudou, nada é feito.
- **Precisa de:** o script 3 do projeto.
- **Produz:** `~/projetos/<projeto>/chaincode/<chaincode>.tar.gz`, `~/projetos/<projeto>/chaincode/<chaincode>.politica` (a política da última definição confirmada) e o chaincode valendo no canal. O contêiner do chaincode (`dev-peer0...`) é criado pelo próprio peer.

**`projeto/exportar-certificados.sh <projeto>`**
- **Faz:** junta num arquivo só o que uma aplicação precisa para falar com os peers do projeto: de cada organização, o certificado e a chave do `User1` e o certificado da CA de TLS do peer. Não leva administradores nem CAs. Mostra também os endereços dos peers e os MSP.
- **Precisa de:** o script 1 do projeto.
- **Produz:** `~/projetos/<projeto>/aplicacao-<projeto>.tar.gz`, só legível pelo dono. Ver [Ligar uma aplicação a um projeto](#ligar-uma-aplicação-a-um-projeto).

**`projeto/identidade.sh <projeto> <org> [Admin|User1]`**
- **Faz:** mostra os `export` que fazem o comando `peer` agir como uma identidade do projeto. O `eval` aplica no terminal atual. Sem o terceiro argumento, usa o `Admin`.
- **Exemplo:**

  ```bash
  eval "$(rede/projeto/identidade.sh lista-espera cetrj User1)"
  ```

  Depois disso ficam prontas também as variáveis `$ORDERER_CA` (certificado para falar com o orderer), `$P` (pasta do projeto) e `$CANAL`.

**`projeto/adicionar-organizacao.sh <projeto> <org>`** e **`projeto/remover-organizacao.sh <projeto> <org>`**: ver [Adicionar ou remover uma organização](#adicionar-ou-remover-uma-organização).

**`projeto/remover.sh <projeto>`** e **`cefet/remover.sh`**: ver [Remover](#remover).

## Testar

### Projeto lista-espera

Antes de qualquer gravação, o administrador do SNT credencia as CETs no chaincode (contrato v1.5). Sem isso, a gravação é recusada com `CET_NAO_AUTORIZADA`:

```bash
./credenciar-cet.sh lista-espera CetRjMSP CET-RJ
./credenciar-cet.sh lista-espera CetSpMSP CET-SP
```

Esperado: `gravado (VALID)` nas duas, e o cadastro com a CET-RJ e a CET-SP ativas. O script fica na raiz do repositório e está explicado no `README.md` da raiz ("Credenciar, listar e descredenciar CETs").

Gravar uma movimentação como a CET-RJ. A política de endosso exige o peer do SNT e o de uma das CETs, por isso a transação vai aos dois peers. O paciente é um pseudônimo fictício (64 caracteres hexadecimais).

```bash
eval "$(rede/projeto/identidade.sh lista-espera cetrj User1)"

EVENTO=$(jq -cn --arg p "$(printf '%064d' 1)" '{idEventoOrigem:"TESTE-0001", paciente:$p, tipo:"INCLUSAO",
  cet:"CET-RJ", orgao:"RIM", dataOcorrencia:"2026-11-01T10:00:00.000Z", sequencia:1}')

peer chaincode invoke -o orderer.cefet:7050 --tls --cafile $ORDERER_CA -C $CANAL -n movimentacao \
  --peerAddresses peer0.cetrj:7051 --tlsRootCertFiles $P/organizacoes/cetrj/peers/peer0.cetrj/tls/ca.crt \
  --peerAddresses peer0.snt:11051 --tlsRootCertFiles $P/organizacoes/snt/peers/peer0.snt/tls/ca.crt \
  --waitForEvent -c "$(jq -cn --arg e "$EVENTO" '{function:"RegistrarMovimentacao", Args:[$e]}')"
```

Esperado: `committed with status (VALID)` e `status:200`.

Consultar a lista como o SNT:

```bash
eval "$(rede/projeto/identidade.sh lista-espera snt User1)"
peer chaincode query -C $CANAL -n movimentacao -c '{"function":"ListaNaData","Args":["2026-11-02",""]}'
```

Esperado: o paciente na posição 1, com status `ATIVO`.

### Projeto exemplo

```bash
eval "$(rede/projeto/identidade.sh exemplo exemplo User1)"

peer chaincode invoke -o orderer.cefet:7050 --tls --cafile $ORDERER_CA -C $CANAL -n registro \
  --peerAddresses $CORE_PEER_ADDRESS --tlsRootCertFiles $CORE_PEER_TLS_ROOTCERT_FILE \
  --waitForEvent -c '{"function":"Gravar","Args":["saudacao","ola, rede do CEFET"]}'

peer chaincode query -C $CANAL -n registro -c '{"function":"Ler","Args":["saudacao"]}'
```

Esperado: `gravado por ExemploMSP` e depois `ola, rede do CEFET`.

### Um projeto não lê o canal do outro

Ainda como `User1@exemplo`, pedir ao orderer o bloco 0 do canal `lista-espera`:

```bash
peer channel fetch 0 /tmp/teste.block -c lista-espera -o orderer.cefet:7050 --tls --cafile $ORDERER_CA
```

Esperado: `can't read the block: &{FORBIDDEN}`. O mesmo acontece com uma organização do `lista-espera` pedindo o canal `exemplo`.

## Criar um projeto novo

1. **Arquivo do projeto:** copiar o modelo.

   ```bash
   cp rede/listagem-projetos/exemplo.conf rede/listagem-projetos/meu-projeto.conf
   ```

2. **Editar o arquivo:**
   - `PROJETO` e `CANAL`: letras minúsculas, números e hífen;
   - `ORGANIZACOES`: uma linha por organização (campos em [O arquivo do projeto](#o-arquivo-do-projeto)). O nome da organização vira nome de contêiner (`ca.<org>`, `peer0.<org>`), então não pode repetir o de outro projeto da mesma máquina;
   - `LOTE_TEMPO` e `LOTE_MAX_TRANSACOES`: quando o orderer fecha um bloco (o que vier primeiro);
   - `CHAINCODE`, `CHAINCODE_PASTA`, `CHAINCODE_LINGUAGEM` e `POLITICA_ENDOSSO`: ver [Chaincode](#chaincode).
3. **Escolher portas livres.** As portas não podem repetir as de outros projetos da mesma máquina. O peer também usa a porta seguinte à dele (7051 e 7052, por exemplo). Portas já usadas:

   | Quem | Portas |
   |---|---|
   | CA do CEFET | 9054, 19054 |
   | Orderer do CEFET | 7050, 7053, 9443 |
   | lista-espera, CET-RJ | 7054, 17054, 7051, 7052, 9444, 5984 |
   | lista-espera, CET-SP | 8054, 18054, 9051, 9052, 9445, 7984 |
   | lista-espera, SNT | 11054, 21054, 11051, 11052, 9446, 9984 |
   | exemplo | 12054, 22054, 13051, 13052, 9447 |

4. **Chaincode:** escrever o seu, ou usar um exemplo pronto (ver [Chaincode](#chaincode)).
5. **Rodar os scripts 1 a 4 de `rede/projeto/` com o nome do projeto.**

## Adicionar ou remover uma organização

O canal guarda na própria configuração a lista das organizações que fazem parte dele. Depois que o canal existe, uma organização entra ou sai por uma **mudança da configuração do canal**:

1. o script busca no orderer a configuração atual do canal;
2. monta a configuração nova (com ou sem a organização) e o pedido de mudança, que tem só a diferença entre as duas;
3. os administradores da maioria das organizações que estão no canal assinam o pedido. É a regra `Admins` do canal (`MAJORITY Admins`, no `configtx.yaml`);
4. o orderer confere as assinaturas e grava um bloco novo, só com a configuração nova. A partir desse bloco, todos os peers e o orderer usam a lista nova.

| Organizações no canal | Assinaturas necessárias |
|---|---|
| 1 | 1 |
| 2 | 2 |
| 3 | 2 |
| 4 | 3 |

- **Quem assina:** as organizações do `.conf` que estão no canal, na ordem do arquivo, até completar a maioria. Os administradores de todas estão na mesma máquina, por isso o script assina por eles. Com organizações em máquinas diferentes, o arquivo do pedido passaria de uma para outra, e cada uma assinaria com o seu administrador (`peer channel signconfigtx`).
- **Para buscar a configuração,** o script usa o administrador do CEFET. O CEFET é a organização do orderer e pode ler os blocos de todos os canais (o orderer guarda todos eles), mas não assina mudanças dos canais dos projetos.

### Adicionar

Exemplo: uma organização nova, a CET-MG, entra no canal do `lista-espera`, que já funciona com as outras três.

1. **Acrescentar a linha da organização** em `ORGANIZACOES`, no `.conf` do projeto, com portas livres (não podem repetir as da tabela em [Criar um projeto novo](#criar-um-projeto-novo)). Para a CET-MG, estas não repetem nenhuma:

   ```bash
     "cetmg|CetMgMSP|10054|20054|10051|9449|10984|Minas Gerais|Belo Horizonte|CET-MG"
   ```

2. **Certificados da organização nova:**

   ```bash
   rede/projeto/1-organizacoes.sh lista-espera
   ```

   Liga a CA nova e emite os certificados do peer, do administrador e do usuário da CET-MG. As organizações que já existiam são puladas ("já existe", "já estava").
3. **Entrada no canal:**

   ```bash
   rede/projeto/adicionar-organizacao.sh lista-espera cetmg
   ```

   O script escreve a definição da organização nova (MSP, regras e peer âncora), com as mesmas regras das outras, e faz a mudança da configuração do canal. No fim, mostra as organizações do canal e quem assinou.
4. **Peer no canal:**

   ```bash
   rede/projeto/3-peers.sh lista-espera
   ```

   Liga o CouchDB e o peer da CET-MG. O peer entra no canal com o bloco 0 e recebe todos os blocos do orderer. Os peers que já estavam no canal não mudam.
5. **Chaincode:**

   ```bash
   rede/projeto/4-chaincode.sh lista-espera
   ```

   Instala o pacote no peer novo. Como a CET-MG ainda não aprovou a definição do chaincode, todas as organizações aprovam de novo, na sequência seguinte.

**Depois de entrar,** a organização nova lê o canal e consulta pelo chaincode. Para gravar, ainda depende de duas coisas:
- **Política de endosso:** a do `.conf` não muda sozinha. No `lista-espera`, `AND('SntMSP.peer',OR('CetRjMSP.peer','CetSpMSP.peer'))` não cita a CET-MG, então uma gravação continua precisando do SNT e da CET-RJ ou da CET-SP. Para a CET-MG endossar, troque a política no `.conf` e rode o script 4 de novo (ele percebe a mudança). Com a política vazia (maioria das organizações), a organização nova passa a contar na maioria sozinha.
- **Regras do chaincode:** cada chaincode pode ter as suas. No `lista-espera`, a organização precisa ser credenciada como CET pelo administrador do SNT, numa transação gravada no canal: `./credenciar-cet.sh lista-espera CetMgMSP CET-MG` (ver o `README.md` da raiz). Sem isso, o chaincode recusa as gravações dela com `CET_NAO_AUTORIZADA`.

**Aplicação:** para uma aplicação usar a organização nova, exporte os certificados de novo (ver [Ligar uma aplicação a um projeto](#ligar-uma-aplicação-a-um-projeto)).

### Remover

```bash
rede/projeto/remover-organizacao.sh lista-espera cetmg
```

- **Antes:** se a `POLITICA_ENDOSSO` cita a organização, troque a política no `.conf` (sem ela) e rode o script 4. O script de remoção confere isso e para se a política ainda citar a organização.
- **Pede confirmação:** digitar o nome da organização.
- **Faz:**
  - a mudança da configuração do canal, sem a organização. A organização que sai só assina se faltar assinatura (num canal de duas organizações, por exemplo, as duas assinam);
  - derruba os contêineres da organização (CA, CouchDB e peer) e apaga o volume do peer e os contêineres e imagens do chaincode dela;
  - apaga a pasta `~/projetos/<projeto>/organizacoes/<org>`, com os certificados;
  - tira a linha da organização do `.conf` e grava de novo o Docker Compose do projeto.
- **O canal continua:** as outras organizações seguem gravando e consultando. A política padrão (maioria) passa a contar só as organizações que ficaram.
- **O que fica:** os blocos que a organização gravou continuam no livro-razão de todos os peers.
- **O que muda para quem saiu:** os certificados da organização deixam de valer no canal. O orderer e os peers recusam os pedidos dela (`FORBIDDEN` e `access denied`).
- **Depois:** o `.conf` mudou; confira com `git diff` e faça o commit. Os nomes da organização continuam no `/etc/hosts`, sem atrapalhar.

### Registro das mudanças

Cada entrada e cada saída deixa uma pasta em `~/projetos/<projeto>/canal/mudancas/`, com a data, a hora e o nome da organização:

| Arquivo | O que é |
|---|---|
| `config-antes.json` | configuração do canal antes da mudança |
| `config-depois.json` | configuração pedida |
| `mudanca.json` | o pedido: só o que muda entre as duas |
| `envelope.pb` | o pedido com as assinaturas colhidas antes do envio (a última vai junto no envio) |
| `config-confirmada.json` | configuração lida no orderer depois da mudança |
| `bloco-confirmado.json` | o bloco com a configuração nova, com todas as assinaturas |
| `<MSP>.json` (entrada) | definição da organização nova, escrita pelo `configtxgen` |
| `<projeto>.conf.antes` (saída) | o `.conf` antes de tirar a linha da organização |

### Organização que sai e volta

Uma organização removida pode voltar com o mesmo nome e o mesmo MSP, pelos mesmos passos de [Adicionar](#adicionar). Ela recebe uma CA e certificados novos.

- **O peer novo dela demora mais para receber os blocos:** cada aprovação de chaincode que a organização fez antes de sair tem dados que só os peers dela guardavam (a coleção privada da própria organização). O peer novo procura esses dados nos outros peers e, como nenhum tem, espera 1 minuto antes de seguir sem eles (`pullRetryThreshold`, no `core.yaml` do peer). São alguns minutos a mais, um para cada aprovação antiga.
- **Enquanto isso,** o `3-peers.sh` avisa que os peers ainda não estão na mesma altura. Espere e rode de novo; só rode o script 4 quando as alturas forem iguais.

## Chaincode

O chaincode é o programa com as regras do projeto: o que pode ser gravado no canal, por quem, e como consultar. Ele roda nos peers das organizações.

**Quem faz o quê:**

| Quem | O quê |
|---|---|
| O aluno | Escreve o código do chaincode (no nosso projeto, `chaincode/movimentacao`) |
| O aluno, no arquivo do projeto | Diz onde o código está (`CHAINCODE_PASTA`), a linguagem, o nome e a política de endosso |
| O `projeto/4-chaincode.sh` | Põe o código no canal sem nenhum comando à mão: compila (TypeScript), roda os testes, empacota, instala nos peers, aprova em cada organização e confirma no canal |

**O que o script precisa:**
- **Uma pasta Node.js** com `package.json`, cujo script `start` é `fabric-chaincode-node start`, e as bibliotecas `fabric-contract-api` e `fabric-shim` (ver `rede/exemplos/registro/package.json`).
- **Em TypeScript:** o `package.json` precisa também dos scripts `build` e `test`. O script 4 roda os dois antes de empacotar.
- **`CHAINCODE_PASTA`:** relativa à raiz do repositório, ou um caminho completo. Assim o código pode ficar em qualquer pasta da máquina, fora deste repositório.
- **`POLITICA_ENDOSSO`:** quais organizações precisam endossar cada gravação (por exemplo, `"AND('SntMSP.peer',OR('CetRjMSP.peer','CetSpMSP.peer'))"`). Vazio usa a maioria das organizações do canal.

**Limites do script:**
- **Só chaincode em Node.js** (JavaScript ou TypeScript). Para Go ou Java, o empacotamento (`--lang node`) e a compilação precisam ser adaptados.
- **Um chaincode por projeto.**

**Depois de mudar o código,** basta rodar o script 4 de novo: ele percebe que o pacote mudou e atualiza o chaincode no canal.

### Por onde começar

**1. O exemplo desta pasta, `rede/exemplos/registro`.** O menor chaincode possível, em JavaScript, com duas funções: `Gravar(chave, texto)` e `Ler(chave)`. É o chaincode do projeto `exemplo`.

**2. O exemplo oficial do Fabric, sem programar nada.** O chaincode `asset-transfer-basic` guarda "ativos" com cor, tamanho, dono e valor. Ele vem do `fabric-samples`, o repositório de exemplos do Fabric, mas só a pasta desse chaincode é baixada. A rede de teste do `fabric-samples` (`test-network`) não é usada: o projeto roda na rede do CEFET, montado pelos scripts desta pasta, como qualquer outro. Para subir um projeto de teste com ele:

```bash
# código do exemplo oficial (só a pasta do chaincode)
git clone --depth 1 --filter=blob:none --sparse https://github.com/hyperledger/fabric-samples.git ~/fabric-samples
git -C ~/fabric-samples sparse-checkout set asset-transfer-basic/chaincode-javascript

# arquivo do projeto
cat > rede/listagem-projetos/basico.conf <<'FIM'
PROJETO=basico
CANAL=basico
ORGANIZACOES=(
  "basico|BasicoMSP|14054|24054|15051|9448||Rio de Janeiro|Nova Friburgo|Projeto Basico"
)
LOTE_TEMPO=2s
LOTE_MAX_TRANSACOES=10
CHAINCODE=basic
CHAINCODE_PASTA=$HOME/fabric-samples/asset-transfer-basic/chaincode-javascript
CHAINCODE_LINGUAGEM=javascript
POLITICA_ENDOSSO=""
FIM

# projeto no ar
for s in 1-organizacoes 2-canal 3-peers 4-chaincode; do rede/projeto/$s.sh basico || break; done

# usar: criar os ativos de exemplo e listar
eval "$(rede/projeto/identidade.sh basico basico User1)"
peer chaincode invoke -o orderer.cefet:7050 --tls --cafile $ORDERER_CA -C $CANAL -n basic \
  --peerAddresses $CORE_PEER_ADDRESS --tlsRootCertFiles $CORE_PEER_TLS_ROOTCERT_FILE \
  --waitForEvent -c '{"function":"InitLedger","Args":[]}'
peer chaincode query -C $CANAL -n basic -c '{"function":"GetAllAssets","Args":[]}'
```

- **Esperado:** a lista com seis ativos (`asset1` a `asset6`).
- **Outras funções do exemplo:** `CreateAsset`, `ReadAsset`, `UpdateAsset`, `DeleteAsset`, `AssetExists` e `TransferAsset`.
- **Para tirar o projeto de teste:** `rede/projeto/remover.sh basico`.

**Os exemplos servem para testar e aprender.** Cada chaincode define os seus próprios dados e regras:
- **o `asset-transfer-basic`:** só guarda ativos com `ID`, `Color`, `Size`, `Owner` e `AppraisedValue`;
- **o `registro`:** guarda qualquer texto numa chave, sem nenhuma regra.

Para guardar os dados do seu projeto, com as suas regras:
1. escreva o seu chaincode, ou copie a pasta de um exemplo para o seu repositório e troque os campos e as funções;
2. aponte o `CHAINCODE_PASTA` para a pasta nova;
3. rode o script 4 de novo.

**3. Documentação oficial, para escrever o seu.**
- **O que é um chaincode (smart contract) e como ele se encaixa na rede:** "Smart Contracts and Chaincode", https://hyperledger-fabric.readthedocs.io/en/release-2.5/smartcontract/smartcontract.html.
- **Tutorial de um chaincode do começo ao fim:** "Writing Your First Chaincode", https://hyperledger-fabric.readthedocs.io/en/release-2.5/chaincode4ade.html. O exemplo é em Go, mas as ideias (funções, estado, `putState` e `getState`) são as mesmas em JavaScript.
- **A biblioteca de chaincode em Node.js (`fabric-contract-api`):** https://hyperledger.github.io/fabric-chaincode-node/main/api/, com o guia "Deep dive on Contract Interface", https://hyperledger.github.io/fabric-chaincode-node/main/api/tutorial-deep-dive-contract-interface.html.
- **O código do exemplo oficial,** em JavaScript e em TypeScript: https://github.com/hyperledger/fabric-samples/tree/main/asset-transfer-basic.
- **Uma aplicação que usa esse chaincode:** "Running a Fabric Application", https://hyperledger-fabric.readthedocs.io/en/release-2.5/write_first_app.html.

## Ligar uma aplicação a um projeto

A aplicação (por exemplo, uma API com o Fabric Gateway) pode rodar na máquina da rede ou em outra. Ela precisa de quatro coisas de cada organização com que vai falar:

| O quê | Onde fica, dentro de `organizacoes/<org>/` |
|---|---|
| Certificado do usuário | `usuarios/User1@<org>/msp/signcerts/cert.pem` |
| Chave privada do usuário | `usuarios/User1@<org>/msp/keystore/` (um arquivo `..._sk`) |
| Certificado da CA para o TLS do peer | `peers/peer0.<org>/tls/ca.crt` |
| Endereço do peer e MSP | `peer0.<org>:<porta do peer>` e o MSP da organização, como estão no `.conf` |

**1. Na máquina da rede:** juntar os três primeiros num arquivo.

```bash
rede/projeto/exportar-certificados.sh lista-espera
```

O script grava `~/projetos/lista-espera/aplicacao-lista-espera.tar.gz` e mostra os endereços dos peers e os MSP.

**2. Na máquina da aplicação:** copiar o arquivo (por exemplo, com `scp`) e abrir na mesma pasta que ele teria na máquina da rede:

```bash
rm -rf ~/projetos/lista-espera/organizacoes    # certificados de uma rede anterior, se houver
mkdir -p ~/projetos/lista-espera
tar -xzf aplicacao-lista-espera.tar.gz -C ~/projetos/lista-espera
rm aplicacao-lista-espera.tar.gz
```

**3. Os nomes dos peers** (`peer0.cetrj`...) precisam apontar para o IP da máquina da rede, porque o certificado TLS de cada peer foi emitido para esse nome. Numa aplicação em Docker Compose, com `extra_hosts`; fora do Docker, no `/etc/hosts`. A aplicação só precisa alcançar as portas dos peers. O orderer e as CAs não são acessados por ela.

- **Só o necessário:** com o `User1`, a aplicação grava e consulta pelo chaincode, mas não muda o canal nem o chaincode. Se a máquina da aplicação for invadida, as chaves de administrador continuam só na máquina da rede.
- **As chaves privadas não vão para o Git.** Apague o arquivo `.tar.gz` depois de aberto.
- **Rede recriada:** os certificados mudam; exporte e copie de novo, e reinicie a aplicação. O `rm -rf` do passo 2 é para esse caso: o nome da chave privada (`..._sk`) muda a cada matrícula, e o `tar` deixaria a chave antiga ao lado da nova.

## Remover

**Um projeto:**

```bash
rede/projeto/remover.sh exemplo
```

- **Pede confirmação:** digitar o nome do projeto.
- **Faz:**
  - o orderer deixa de atender o canal;
  - os contêineres e os volumes do projeto são apagados;
  - a pasta `~/projetos/<projeto>` é apagada, com todos os certificados.
- **O resto continua:** a rede do CEFET e os outros projetos não são afetados.

**A rede do CEFET:**

```bash
rede/cefet/remover.sh
```

- **Só funciona** se o orderer não atender mais nenhum canal. Remova antes cada projeto.
- **Pede confirmação:** digitar `APAGAR`.
- **Faz:** apaga a CA, o orderer, os blocos e a pasta `~/rede-cefet`.

## Onde ficam os arquivos

Tudo o que os scripts criam fica fora do repositório, porque inclui chaves privadas:

```text
~/fabric/                         programas (bin/) e configurações de exemplo (config/) do Fabric
~/rede-cefet/
├── compose/rede-cefet.yaml       contêineres da rede do CEFET
└── organizacoes/cefet/
    ├── ca/                       CA do CEFET: configuração, certificado raiz, chave e banco
    ├── registrador/              conta que cadastra identidades na CA
    ├── msp/                      MSP da organização (certificado raiz e config.yaml)
    ├── orderers/orderer.cefet/   msp/ (identidade) e tls/ (TLS de servidor)
    └── usuarios/Admin@cefet/     msp/ (identidade) e tls/ (TLS de cliente, para o osnadmin)
~/projetos/<projeto>/
├── compose/<projeto>.yaml        contêineres do projeto
├── organizacoes/<org>/           ca/, registrador/, msp/, peers/peer0.<org>/, usuarios/Admin@<org>/, usuarios/User1@<org>/
├── configtx/configtx.yaml        configuração do canal, como ele foi criado
├── canal/<canal>.block           bloco 0 do canal
├── canal/mudancas/               registro de cada organização que entrou ou saiu do canal
└── chaincode/                    pacote do chaincode (.tar.gz) e política da última definição (.politica)
```

Os blocos ficam nos volumes Docker: `rede-cefet_orderer.cefet` (orderer) e `<projeto>_peer0.<org>` (cada peer).

## Problemas conhecidos

- **Canal removido à mão e criado de novo com o mesmo nome:**
  - **o que acontece:** o `osnadmin channel remove` apaga os blocos do canal, mas o orderer guarda o registro do Raft dele (pastas `etcdraft/wal/<canal>` e `etcdraft/snapshot/<canal>` no volume do orderer). Ao criar de novo um canal com o mesmo nome, o orderer encontra o registro antigo e para com `panic` ("unexpected Previous block hash");
  - **nos scripts:** o `projeto/remover.sh` apaga esse registro, e o `projeto/2-canal.sh` apaga de novo antes de ativar um canal;
  - **se o canal foi removido à mão:**

    ```bash
    docker run --rm -v rede-cefet_orderer.cefet:/dados node:22-slim \
      rm -rf /dados/etcdraft/wal/<canal> /dados/etcdraft/snapshot/<canal>
    ```

- **Contêineres parados com nomes aleatórios** (`stoic_saha`, `bold_merkle`...) e status `Created`:
  - **o que são:** sobras da montagem das imagens do chaincode. O peer 2.5.16 monta cada imagem sem apagar os contêineres intermediários (dois por imagem);
  - **nos scripts:** o `projeto/4-chaincode.sh` e o `projeto/remover.sh` apagam essas sobras (só as que vêm da imagem `fabric-nodeenv`).
- **"port is already allocated":** a porta já é usada por outro projeto ou programa. Trocar a porta no `.conf`.
- **"permission denied" no `/var/run/docker.sock`:** o usuário não está no grupo `docker`.
- **Nome não encontrado (`orderer.cefet`, `peer0...`):** conferir o `/etc/hosts` e a variável `IP_REDE`.
- **Validade:** os certificados das identidades valem 1 ano (`8760h`); os certificados raiz das CAs, 15 anos.

## Simplificações desta rede

- **Uma CA por organização** para identidade e TLS (perfil `tls`). A documentação do Fabric CA recomenda uma CA de TLS separada, mas aceita uma CA com os dois perfis, como faz a test-network.
- **Um orderer só,** sem tolerância a falha (Raft com um nó).
- **Um peer por organização.**
- **As organizações de um projeto na mesma máquina,** com os administradores de todas. Por isso o `adicionar-organizacao.sh` e o `remover-organizacao.sh` assinam por todas. Com organizações em máquinas diferentes, o pedido de mudança do canal passaria de uma máquina para outra.
- **Banco SQLite nas CAs** e senhas num arquivo.

## Fontes

- Instalação dos programas e imagens: https://hyperledger-fabric.readthedocs.io/en/release-2.5/install.html
- Implantação da CA: https://hyperledger-fabric-ca.readthedocs.io/en/latest/deployguide/cadeploy.html
- Cadastro e matrícula de identidades: https://hyperledger-fabric-ca.readthedocs.io/en/latest/deployguide/use_CA.html
- Guia do Fabric CA: https://hyperledger-fabric-ca.readthedocs.io/en/latest/users-guide.html
- MSP e NodeOUs: https://hyperledger-fabric.readthedocs.io/en/release-2.5/membership/membership.html
- Orderer em produção: https://hyperledger-fabric.readthedocs.io/en/release-2.5/deployorderer/ordererchecklist.html
- Peer em produção: https://hyperledger-fabric.readthedocs.io/en/release-2.5/deploypeer/peerchecklist.html
- Canal sem canal de sistema (`osnadmin`): https://hyperledger-fabric.readthedocs.io/en/release-2.5/create_channel/create_channel_participation.html
- Comando `osnadmin channel`: https://hyperledger-fabric.readthedocs.io/en/release-2.5/commands/osnadminchannel.html
- `configtx.yaml`: https://hyperledger-fabric.readthedocs.io/en/release-2.5/create_channel/create_channel_config.html
- Políticas: https://hyperledger-fabric.readthedocs.io/en/release-2.5/policies/policies.html
- Mudar a configuração de um canal: https://hyperledger-fabric.readthedocs.io/en/release-2.5/config_update.html
- Adicionar uma organização a um canal: https://hyperledger-fabric.readthedocs.io/en/release-2.5/channel_update_tutorial.html
- Políticas de endosso: https://hyperledger-fabric.readthedocs.io/en/release-2.5/endorsement-policies.html
- Ciclo de vida do chaincode: https://hyperledger-fabric.readthedocs.io/en/release-2.5/chaincode_lifecycle.html
- Implantar um chaincode: https://hyperledger-fabric.readthedocs.io/en/release-2.5/deploy_chaincode.html
- CouchDB como banco de estado: https://hyperledger-fabric.readthedocs.io/en/release-2.5/couchdb_as_state_database.html
- Dados privados e coleções da própria organização: https://hyperledger-fabric.readthedocs.io/en/release-2.5/private-data/private-data.html
- Exemplo oficial (test-network): https://github.com/hyperledger/fabric-samples/tree/main/test-network
- Chaincode de exemplo oficial (`asset-transfer-basic`): https://github.com/hyperledger/fabric-samples/tree/main/asset-transfer-basic
- Biblioteca de chaincode em Node.js: https://hyperledger.github.io/fabric-chaincode-node/main/api/
