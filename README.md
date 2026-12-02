[![Hyperledger Fabric](https://img.shields.io/badge/Hyperledger_Fabric-2.5_LTS-2F3134?style=for-the-badge&logo=hyperledger&logoColor=white)](https://hyperledger-fabric.readthedocs.io/en/release-2.5/)
[![Swagger](https://img.shields.io/badge/Swagger-OpenAPI_3.0-85EA2D?style=for-the-badge&logo=swagger&logoColor=black)](http://localhost:3000/api-docs)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Node.js](https://img.shields.io/badge/Node.js-22_LTS-5FA04E?style=for-the-badge&logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?style=for-the-badge&logo=docker&logoColor=white)](https://www.docker.com/)

# Rastreabilidade e Auditoria do SNT com Hyperledger Fabric

> Camada complementar baseada em Event Sourcing e blockchain permissionada (Hyperledger Fabric 2.5 LTS) para prover transparência, imutabilidade e auditoria temporal à lista de espera de transplantes do Sistema Nacional de Transplantes (SNT).

Trabalho de Conclusão de Curso (TCC) em Sistemas de Informação — **UFCIRJ - Campus Nova Friburgo** *(antigo CEFET/RJ)*.  
**Orientador:** Prof. Nilson Mori Lazarin

---

## Características Principais

- **Event Sourcing:** Cada alteração na lista de espera é registrada como um evento imutável em ledger distribuído.
- **Rede Permissionada:** Três organizações consorciadas no canal `lista-espera`: CetRjMSP (CET-RJ), CetSpMSP (CET-SP) e SntMSP (SNT Nacional como auditor), num orderer da organização de infraestrutura do CEFET (CefetMSP).
- **Privacidade e LGPD:** Pacientes identificados exclusivamente por pseudônimos criptográficos (HMAC-SHA256). Dados pessoais sensíveis não trafegam e não são gravados na blockchain.
- **Consultas Temporais Determinísticas:** Reconstrução do estado exato da lista e da posição do paciente em qualquer data passada via consultas de histórico.
- **Portal de Auditoria e Transparência:** Interface web com auditoria temporal (incluindo navegação `‹` / `›` entre movimentações), filtro dinâmico por CET (`GET /cets`), filtro por órgão, busca direta por RGCT ou pseudônimo e botão **Ver na blockchain**.
- **Governança de CETs no Ledger:** O administrador do SNT (`Admin@snt`) credencia e descredencia organizações CET diretamente na blockchain (`CredenciarCet` / `DescredenciarCet`), sem alterar código-fonte.
- **Política de Endosso:** Transações de gravação exigem validação e endosso mandatório do SNT e de uma CET configurada em `POLITICA_ENDOSSO` (inicialmente `AND('SntMSP.peer', OR('CetRjMSP.peer','CetSpMSP.peer'))`).
- **Integração Não-Invasiva:** Atua como camada auxiliar receptora das movimentações já registradas pelo sistema legado do SNT.

### Modelo de Domínio, Fila por Órgão e LGPD

- **Listas separadas por órgão (v1.4):** Suporta `RIM`, `FIGADO`, `CORACAO`, `PULMAO`, `PANCREAS` e `CORNEA`. O paciente pertence ao órgão da sua `INCLUSAO` e a posição é calculada apenas dentro da fila desse órgão.
- **Posição determinística por tempo de espera:** Apenas pacientes `ATIVO` recebem posição (`1º`, `2º`, ...), ordenada pela `dataInclusao` (desempate lexicográfico pelo `idEventoOrigem` da inclusão). Pacientes `SUSPENSO` ficam com `posicao: null`, mas mantêm sua `dataInclusao` original e retornam à posição natural na `REATIVACAO`. Pacientes `REMOVIDO` (`transplante` ou `obito`) saem definitivamente e não aceitam novos eventos. *(Na PoC, a posição audita antiguidade e integridade da fila; critérios clínicos e compatibilidade biológica continuam sob responsabilidade do SNT.)*
- **Pseudonimização e Whitelist (LGPD):** Identificadores reais (CPF/RGCT) são convertidos previamente via `HMAC-SHA256` em 64 caracteres hexadecimais minúsculos. Tanto a API quanto o chaincode rejeitam campos extras fora do contrato (`nomeReal`, `cpf`, `posicao`, etc.).
- **Chaves no World State (CouchDB):** `PAC#<pseudonimo>` (estado atual do paciente), `PAC#<pseudonimo>#<idEventoOrigem>` (evento imutável), `EVT#<idEventoOrigem>` (marcador de idempotência), `CET#<mspId>` (cadastro ativo/inativo da CET) e `SIGLA#<sigla>` (unicidade de sigla ativa).

---

## Arquitetura

```text
 ┌─────────────────────┐           POST /eventos            ┌────────────────────────┐
 │   Simulador SNT     │ ─────────────────────────────────> │        API REST        │
 │ (Cria movimentações │                                    │  (Node.js + Express +  │
 │     fictícias)      │                                    │      TypeScript)       │
 └─────────────────────┘                                    └───────────┬────────────┘
                                                                        │ Fabric Gateway SDK
 ┌─────────────────────┐   GET /pacientes/:pseudonimo/historico         │ (@hyperledger/fabric-gateway)
 │   Portal Público    │   GET /lista?data=...                          ▼
 │  (Consulta Cidadão) │ ─────────────────────────────────> ┌────────────────────────┐
 └─────────────────────┘                                    │  Rede Fabric (Canal)   │
                                                            │  - Peer CetRj (CET-RJ) │
                                                            │  - Peer CetSp (CET-SP) │
                                                            │  - Peer Snt (SNT)      │
                                                            │  - Chaincode CouchDB   │
                                                            └────────────────────────┘
```

---

## Estrutura do Repositório

```text
tcc-fabric-network/
├── rede/           # Scripts da rede Fabric reutilizável da instituição e dos projetos (ver rede/README.md e rede/COMANDOS.md)
├── chaincode/      # Smart contract movimentacao em TypeScript e testes unitários (ver chaincode/movimentacao/README.md)
├── api/            # API REST em Express/TypeScript, Fabric Gateway e testes unitários (ver api/README.md)
├── simulador/      # Simulador de 100 movimentações fictícias do SNT (ver simulador/README.md)
├── portal/         # Interface web pública para consulta individual, lista por órgão e gerador HMAC (ver portal/README.md)
├── docs/           # Contrato de dados e interfaces (contrato.md) e coleção Postman (postman_collection.json)
├── testes/         # Scripts de concorrência e benchmark de desempenho + guia de execução (ver testes/README.md)
├── resultados/     # Resumo dos experimentos executados nas VMs da instituição (ver resultados/README.md)
├── credenciar-cet.sh           # Script para credenciar, listar e descredenciar CETs no ledger (Admin@snt)
├── setup.sh                    # Provisionamento inicial do ambiente Linux/Docker
└── docker-compose*.yml         # Composição da aplicação (modo memória e modo Fabric real)
```

### Guias rápidos por pasta

- **Preparação e operação da rede:** [`rede/README.md`](rede/README.md) e [`rede/COMANDOS.md`](rede/COMANDOS.md)
- **Contrato de dados, chaves e erros:** [`docs/contrato.md`](docs/contrato.md) e [`chaincode/movimentacao/README.md`](chaincode/movimentacao/README.md)
- **Aplicação (API, simulador e portal):** [`api/README.md`](api/README.md), [`simulador/README.md`](simulador/README.md) e [`portal/README.md`](portal/README.md)
- **Testes e resultados:** [`testes/README.md`](testes/README.md), [`docs/postman_collection.json`](docs/postman_collection.json) e [`resultados/README.md`](resultados/README.md)

### Divisão de Responsabilidades

| Módulo | Descrição | Responsável |
|---|---|---|
| Rede Fabric (`lista-espera`) | Topologia base com 3 organizações (`cetrj`, `cetsp`, `snt`), peers, orderer Raft e Fabric CA, além da entrada/saída dinâmica de organizações | Vinicius Maçulo |
| Chaincode `movimentacao` | Smart contract para validação de autoria e persistência no CouchDB | Vinicius Maçulo |
| API REST Central | Ingestão de eventos, autenticação de CETs e interface com o gateway Fabric | Kevin Perrout |
| Simulador do SNT | Geração de cenários de movimentação e envio com validação de idempotência | Kevin Perrout |
| Portal de Consulta | Interface web para consulta de status por pseudônimo e por data | Kevin Perrout |
| Contrato de Integração | Especificação formal de dados e interfaces em `docs/contrato.md` | Ambos |

---

## Requisitos de Ambiente

- **Linux / WSL 2** (Debian 13 nas máquinas da instituição ou Ubuntu 22.04 / 24.04 LTS)
- **Docker e Docker Compose** (instalados automaticamente via `setup.sh`)
- **Node.js** (v22 LTS) e **npm**
- **Hyperledger Fabric** v2.5.16 LTS e **Fabric CA** v1.5.15

---

## Instalação Rápida no Servidor (`setup.sh`)

Para configurar um servidor Linux do zero (incluindo tratamento de proxies de rede, instalação do Docker, Node.js 22 LTS, arquivos `.env` e compilação dos contêineres):

```bash
# Executar o script de provisionamento:
chmod +x setup.sh
./setup.sh

# Ou provisionar e já iniciar a API e o Portal web imediatamente:
./setup.sh --start
```

### O que o `setup.sh` executa:
1. **Pacotes essenciais:** Atualiza o repositório do sistema e instala `curl`, `git`, `jq`, `ca-certificates`, `gnupg` e `build-essential`.
2. **Tratamento de Proxy:** Detecta proxies de rede (comuns em redes acadêmicas e corporativas) e ajusta `NO_PROXY` para evitar bloqueios nas comunicações locais e contêineres Docker.
3. **Docker Engine e Plugin Compose:** Configura o repositório oficial da Docker e instala a versão estável mais recente.
4. **Permissões de Usuário:** Adiciona o usuário atual ao grupo `docker` (dispensando o uso contínuo de `sudo`).
5. **Node.js 22 LTS:** Instala o Node.js e npm via NodeSource caso ainda não estejam presentes.
6. **Configuração de Ambiente:** Cria os arquivos `.env` em `api/` e `simulador/` a partir dos arquivos `.env.exemplo`.
7. **Build dos Contêineres:** Compila as imagens Docker da API REST (com o Portal embutido) e do Simulador.

> **Dica:** Se o servidor também for hospedar a rede Fabric (CAs, peers e orderer), passe o parâmetro `./setup.sh --fabric` para baixar adicionalmente os binários do Fabric 2.5.16 e as imagens oficiais.

---

## Executando com Docker Compose

Após a instalação (ou no dia a dia da aplicação):

```bash
# 1. Subir a API REST e o Portal Web em segundo plano
docker compose up -d api

# 2. Executar a simulação de 100 eventos do SNT contra a API
docker compose run --rm simulador

# 3. Acompanhar os logs da API em tempo real
docker compose logs -f api

# 4. Parar todos os serviços
docker compose down
```

* **Portal Público:** `http://localhost:3000/`
* **Swagger UI (Documentação OpenAPI):** `http://localhost:3000/api-docs`
* **Health Check:** `http://localhost:3000/health`

---

## Executando com a rede Fabric real

Por padrão a API executa com o chaincode em memória para testes (`fabricTestes.ts`). Para gravar e consultar na rede Hyperledger Fabric real, a rede e a aplicação podem ficar em máquinas separadas (é o caso do CEFET) ou na mesma máquina. A aplicação só precisa alcançar as portas dos peers (7051, 9051 e 11051) na máquina da rede.

**1. Na máquina da rede:** rede no ar, chaincode instalado, CETs credenciadas pelo administrador do SNT e os certificados que a aplicação precisa (ver `rede/README.md`).

```bash
rede/cefet/1-preparar-maquina.sh
rede/cefet/2-subir-ca.sh
rede/cefet/3-subir-orderer.sh
rede/projeto/1-organizacoes.sh lista-espera
rede/projeto/2-canal.sh lista-espera
rede/projeto/3-peers.sh lista-espera
rede/projeto/4-chaincode.sh lista-espera

# Credenciar as CETs iniciais no ledger (como Admin@snt, com o endosso do SNT e de uma CET)
./credenciar-cet.sh lista-espera CetRjMSP CET-RJ
./credenciar-cet.sh lista-espera CetSpMSP CET-SP

# Só o User1 e o certificado de TLS do peer de cada organização, num arquivo
rede/projeto/exportar-certificados.sh lista-espera
```

**2. Na máquina da aplicação:** copiar o arquivo `~/projetos/lista-espera/aplicacao-lista-espera.tar.gz` da máquina da rede (por exemplo, com `scp`) e abrir:

```bash
rm -rf ~/projetos/lista-espera/organizacoes    # chaves de uma rede anterior (senão ficam ao lado das novas)
mkdir -p ~/projetos/lista-espera
tar -xzf aplicacao-lista-espera.tar.gz -C ~/projetos/lista-espera
rm aplicacao-lista-espera.tar.gz
```

**3. Na máquina da aplicação, na raiz do repositório:** o arquivo `.env` com o IP da máquina da rede e os tokens das CETs (ou a variável `CETS` em JSON para incluir novas CETs sem alterar código).

```bash
cp .env.exemplo .env
nano .env        # IP_REDE, tokens (gerados com: openssl rand -hex 32) e, se houver CETs extras, CETS
```

**4. API ligada à rede e simulador** (o segundo arquivo do Compose troca só o que muda):

```bash
docker compose -f docker-compose.yml -f docker-compose.fabric.yml up -d --build api

# Conferir: o modo deve ser FABRIC_REAL
curl http://localhost:3000/health

# Conferir as CETs ativas credenciadas no ledger
curl http://localhost:3000/cets

# Enviar os 100 eventos do simulador para a rede (cada evento espera o bloco, cerca de 2 s)
docker compose build simulador
docker compose -f docker-compose.yml -f docker-compose.fabric.yml run --rm simulador
```

O `docker-compose.fabric.yml`:
- aponta os nomes `peer0.cetrj`, `peer0.cetsp` e `peer0.snt` para o `IP_REDE` do `.env` (`extra_hosts`). O certificado TLS de cada peer foi emitido para esse nome;
- lê os tokens das CETs do `.env` (`TOKEN_CET_RJ`/`TOKEN_CET_SP` ou a lista JSON `CETS`): com a rede real, os tokens de desenvolvimento não valem;
- monta a pasta `~/projetos/lista-espera/organizacoes` (certificados e chaves) **só para leitura**. Essa pasta fica fora do repositório e nunca vai para o Git;
- sobe o `configtxlator` (imagem oficial `hyperledger/fabric-tools`), usado pelo botão "Ver na blockchain".

Quem assina cada operação:

| Operação | Identidade | Onde roda / Peer usado |
|---|---|---|
| `POST /eventos` com token de uma CET (`CET-RJ`, `CET-SP`, `CET-MG`, ...) | `User1` da respectiva CET (`CetRjMSP`, `CetSpMSP`, `CetMgMSP`...) | Máquina da API → `peer0.<org>`, endosso da CET e do SNT |
| Consultas do portal (`GET /lista`, `/historico`, `/cets`) e `/fabric/...` | `User1` da `SntMSP` (`hf.Type = "client"`) | Máquina da API → `peer0.snt` |
| `CredenciarCet` / `DescredenciarCet` (governança de CETs) | `Admin` da `SntMSP` (`hf.Type = "admin"`) | Somente terminal da máquina da rede → endosso do SNT e de uma CET |

> **Separação de segurança:** a API (exposta na rede/internet) possui apenas os certificados `User1` exportados por `rede/projeto/exportar-certificados.sh` e **não tem rota** para credenciar ou descredenciar CETs. Somente o `Admin@snt`, cuja chave privada permanece restrita à máquina da rede Fabric, consegue alterar o cadastro de CETs no chaincode.

Se a rede for derrubada e subida de novo, os certificados mudam: exporte e copie de novo (passos 1 e 2) e reinicie a API (`docker compose -f docker-compose.yml -f docker-compose.fabric.yml restart api`).

### Credenciar, listar e descredenciar CETs (v1.5)

Para incluir uma nova CET (ex.: **CET-MG**) sem editar nenhuma linha de código-fonte do chaincode, da API ou do portal. O credenciamento é feito pelo script `credenciar-cet.sh`, na raiz do repositório, na máquina da rede (onde fica a chave do `Admin@snt`):

```bash
./credenciar-cet.sh lista-espera <MSP> <sigla>            # credencia (ex.: CetMgMSP CET-MG)
./credenciar-cet.sh lista-espera --descredenciar <MSP>    # descredencia
./credenciar-cet.sh lista-espera --listar                 # cadastro de CETs (ativas e inativas)
```

1. **Entrar no canal e na política de endosso (máquina da rede):**
   * Acrescente a linha da nova organização em `ORGANIZACOES` no `rede/listagem-projetos/lista-espera.conf` (ex.: `cetmg|CetMgMSP|...`) e inclua `CetMgMSP.peer` na `POLITICA_ENDOSSO`.
   * Rode em sequência (detalhes em `rede/README.md`):
     ```bash
     rede/projeto/1-organizacoes.sh lista-espera
     rede/projeto/adicionar-organizacao.sh lista-espera cetmg
     rede/projeto/3-peers.sh lista-espera
     rede/projeto/4-chaincode.sh lista-espera
     ```
2. **Credenciar a CET no ledger (máquina da rede, como `Admin@snt`):**
   ```bash
   ./credenciar-cet.sh lista-espera CetMgMSP CET-MG
   ```
   O script mostra quem assina (o certificado do `Admin@snt`, com `hf.Type` = `admin`) e quem endossa. Depois mostra o bloco da transação, quem assinou, quem endossou, o código de validação e o cadastro de CETs. A partir daí, a `CET-MG` já aparece em `GET /cets` e no filtro do portal, porque essa rota lê o cadastro no ledger.
   *(Enquanto não for credenciada pelo `Admin@snt`, qualquer tentativa de envio pela `CET-MG` é recusada pelo chaincode com `403 CET_NAO_AUTORIZADA`.)*
3. **Exportar os certificados atualizados (máquina da rede → máquina da aplicação):**
   Rode `rede/projeto/exportar-certificados.sh lista-espera` na máquina da rede e extraia o novo `aplicacao-lista-espera.tar.gz` em `~/projetos/lista-espera` na máquina da aplicação, com os comandos do passo 2 de "Executando com a rede Fabric real" (o primeiro apaga os certificados antigos).
4. **Configurar a variável `CETS` no `.env` da aplicação e reiniciar a API:**
   Na variável `CETS`, informe todas as CETs em JSON (para novas CETs, o `endpoint` pode apontar diretamente para `<IP_REDE>:<PORTA_PEER>`, sem precisar alterar `extra_hosts`):
   ```env
   CETS='[{"sigla":"CET-RJ","mspId":"CetRjMSP","dominio":"cetrj","endpoint":"peer0.cetrj:7051","token":"<TOKEN_RJ>"},{"sigla":"CET-SP","mspId":"CetSpMSP","dominio":"cetsp","endpoint":"peer0.cetsp:9051","token":"<TOKEN_SP>"},{"sigla":"CET-MG","mspId":"CetMgMSP","dominio":"cetmg","endpoint":"192.168.56.10:10051","token":"<TOKEN_MG>"}]'
   ```
   Reinicie a API:
   ```bash
   docker compose -f docker-compose.yml -f docker-compose.fabric.yml up -d api
   ```
   A partir desse momento, a `CET-MG` aparece automaticamente em `GET /cets` e no filtro de CETs do Portal, e já pode enviar movimentações em `POST /eventos`.

**Para consultar todas as CETs registradas** (ativas e inativas no ledger):
```bash
./credenciar-cet.sh lista-espera --listar
```
*(Pela API pública, `GET /cets` retorna apenas as CETs com `ativa: true`.)*

**Para descredenciar uma CET** (bloqueia novas gravações dela, inclusive para pacientes já incluídos anteriormente, mantendo todo o histórico na blockchain):
```bash
./credenciar-cet.sh lista-espera --descredenciar CetMgMSP
```
*(Opcionalmente, se quiser retirar a organização também do canal Fabric, veja `rede/projeto/remover-organizacao.sh` em `rede/README.md`. Antes, tire o `CetMgMSP.peer` da `POLITICA_ENDOSSO` e rode `rede/projeto/4-chaincode.sh lista-espera`: o script de remoção não tira uma organização citada na política.)*

**O que o `credenciar-cet.sh` faz por dentro:** assume a identidade do `Admin@snt` (`rede/projeto/identidade.sh lista-espera snt Admin`) e envia a transação ao peer do SNT e ao peer da primeira CET da `POLITICA_ENDOSSO` do `.conf`, como pede a política. Com `MOSTRAR_COMANDOS=1` antes do script, ele mostra o comando com os valores. Para a CET-MG, o comando é:

```bash
peer chaincode invoke -o orderer.cefet:7050 --tls --cafile $ORDERER_CA -C lista-espera -n movimentacao \
  --peerAddresses peer0.snt:11051 --tlsRootCertFiles $P/organizacoes/snt/peers/peer0.snt/tls/ca.crt \
  --peerAddresses peer0.cetrj:7051 --tlsRootCertFiles $P/organizacoes/cetrj/peers/peer0.cetrj/tls/ca.crt \
  --waitForEvent -c '{"function":"CredenciarCet","Args":["CetMgMSP","CET-MG"]}'
```

Depois, o script busca o bloco da transação no peer do SNT (`peer channel fetch`), traduz com o `configtxlator` e lê o cadastro com `ListarCets`.

### Botão "Ver na blockchain"

Com a rede real, cada evento da linha do tempo do portal (e a situação atual do paciente) tem o botão **Ver na blockchain**. Ele abre `/fabric/transacoes/<txId>`, que mostra a transação como está guardada no peer do SNT:

1. a API pede a transação ao peer pelo `qscc` (chaincode de sistema que já vem em todo peer);
2. o `configtxlator`, ferramenta oficial do Fabric, converte os bytes em JSON;
3. a API devolve esse JSON sem alterar nada.

No JSON aparecem o `tx_id`, o canal, a data, quem assinou (`mspid`), os endossos dos peers, as chaves gravadas e o `validationCode` (0 = transação válida). Para conferir sem depender da API, baixe os bytes originais e converta com a ferramenta do Fabric (na máquina da rede, o programa `configtxlator` fica em `~/fabric/bin`):

```bash
curl -o tx.pb http://localhost:3000/fabric/transacoes/<txId>/bruto
configtxlator proto_decode --type protos.ProcessedTransaction --input tx.pb
```

Num Fabric permissionado o navegador não fala direto com o peer: o peer só aceita gRPC com uma identidade emitida pela CA de uma organização do canal. Por isso a API, com a identidade do SNT, faz esse papel e só repassa o que o peer devolveu.

---

## Executando Localmente (Sem Docker)

### 1. API REST

A API possui dois modos de execução no arquivo `.env`:
- `USAR_FABRIC_TESTES=true` (ou `USAR_FABRIC_FALSO=true`): Executa com ledger em memória para testes rápidos e desenvolvimento (`fabricTestes.ts`).
- `USAR_FABRIC_TESTES=false` (ou `USAR_FABRIC_FALSO=false`): Conecta aos peers da rede Fabric via gRPC com TLS e certificados X.509 (`fabric.ts`).

```bash
cd api
npm install
cp .env.exemplo .env

# Executar testes unitarios
npm test

# Iniciar servidor de desenvolvimento
npm run dev
```

A documentação interativa OpenAPI está disponível em `http://localhost:3000/api-docs`.

Para rodar os testes de integração de rotas:
```bash
npm run test:rotas
```

A coleção completa de requisições para o **Postman** (com 24 chamadas estruturadas em pastas e testes automatizados) está em `docs/postman_collection.json`.

### 2. Simulador do SNT

```bash
cd simulador
npm install
cp .env.exemplo .env

# Executar testes unitarios dos cenarios
npm test

# Executar a emissao dos 100 eventos para a API
npm start
```

### 3. Chaincode `movimentacao` (testes unitários sem rede)

```bash
cd chaincode/movimentacao
npm install

# Executar testes unitários com ledger simulado em memória
npm test

# Compilar TypeScript para dist/
npm run build
```

### 4. Testes de Concorrência e Desempenho

Os scripts de carga e medição ficam em [`testes/`](testes/README.md) e gravam os arquivos JSON de saída em [`resultados/`](resultados/README.md):

```bash
# Concorrência com 4 operadores simultâneos (CET-RJ e CET-SP)
node testes/testar-concorrencia.js

# Benchmark de reconstrução (estado atual), curva de gravação (1 a 50 remetentes) e escala de leitura
node testes/benchmark-desempenho.js reconstrucao-atual
node testes/benchmark-desempenho.js gravacao --niveis=1,5,10,20,30,50 --duracao=20
node testes/benchmark-desempenho.js escala --alvos=4545,13545 --paralelo=20
```

Os resultados medidos nas máquinas da instituição estão consolidados em [`resultados/README.md`](resultados/README.md).

---

## Endpoints da API

A especificação completa está documentada em `docs/contrato.md` e no Swagger UI (`/api-docs`).

| Método | Endpoint | Autenticação | Descrição |
|---|---|---|---|
| `GET` | `/health` | Aberto | Status operacional da API e modo de execução |
| `POST` | `/eventos` | `Bearer <token>` | Grava uma movimentação no ledger (retorna HTTP 201). Recusa duplicatas com HTTP 409 |
| `GET` | `/pacientes/:pseudonimo/historico` | Aberto | Histórico de movimentações e status do paciente até data limite |
| `GET` | `/lista?data=AAAA-MM-DD` | Aberto | Lista de pacientes ordenada na data informada |
| `GET` | `/cets` | Aberto | Lista as CETs ativas credenciadas no ledger |
| `GET` | `/fabric/transacoes/:txId` | Aberto | Transação como está no peer do SNT (JSON do `configtxlator`). Só com a rede real |
| `GET` | `/fabric/transacoes/:txId/bloco` | Aberto | Bloco que contém a transação |
| `GET` | `/fabric/transacoes/:txId/bruto` | Aberto | Bytes originais da transação (`.pb`) |
| `GET` | `/fabric/blocos/:numero` | Aberto | Bloco pelo número (com `previous_hash` e `data_hash`) |
| `GET` | `/fabric/blocos/:numero/bruto` | Aberto | Bytes originais do bloco (`.pb`) |
| `GET` | `/fabric/canal` | Aberto | Altura do canal e hash do último bloco |

---

## Segurança e Privacidade

- **Dados Sintéticos:** Todos os eventos, pacientes e transações gerados no simulador são fictícios.
- **Isolamento de Credenciais:** Certificados criptográficos, chaves privadas e arquivos de variáveis de ambiente (`.env` e `rede/segredos.env`) são ignorados pelo controle de versão. As chaves administrativas (`Admin@...`) nunca saem da máquina da rede.
- **Validação em Profundidade:** O chaincode confere sozinho todas as regras do contrato (independentemente da API) e devolve códigos padronizados: `400 DADOS_INVALIDOS` (formato, whitelist, datas inválidas ou órgão divergente), `403 CET_NAO_AUTORIZADA` (CET não credenciada, descredenciada ou sem permissão administrativa), `409 EVENTO_DUPLICADO` (idempotência de `idEventoOrigem`) e `422 TRANSICAO_INVALIDA` (transição de status, CET diferente da inclusão, sequência fora de ordem ou data retroativa).

---

## Autores

- [**Kevin Perrout**](https://github.com/kevinperrout)
- [**Vinicius Maçulo**](https://github.com/viniciusmaculo)
- **Instituição:** UFCIRJ - Campus Nova Friburgo *(antigo CEFET/RJ)*
- **Curso:** Bacharelado em Sistemas de Informação
