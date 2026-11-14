[![Hyperledger Fabric](https://img.shields.io/badge/Hyperledger_Fabric-2.5_LTS-2F3134?style=for-the-badge&logo=hyperledger&logoColor=white)](https://hyperledger-fabric.readthedocs.io/en/release-2.5/)
[![Swagger](https://img.shields.io/badge/Swagger-OpenAPI_3.0-85EA2D?style=for-the-badge&logo=swagger&logoColor=black)](http://localhost:3000/api-docs)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Node.js](https://img.shields.io/badge/Node.js-22_LTS-5FA04E?style=for-the-badge&logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![Docker](https://img.shields.io/badge/Docker-WSL2_Ubuntu_24.04-2496ED?style=for-the-badge&logo=docker&logoColor=white)](https://www.docker.com/)

# Rastreabilidade e Auditoria do SNT com Hyperledger Fabric

> Camada complementar baseada em Event Sourcing e blockchain permissionada (Hyperledger Fabric 2.5 LTS) para prover transparência, imutabilidade e auditoria temporal à lista de espera de transplantes do Sistema Nacional de Transplantes (SNT).

Trabalho de Conclusão de Curso (TCC) em Sistemas de Informação — **CEFET/RJ (Campus Nova Friburgo)**.  
**Orientador:** Prof. Nilson Mori Lazarin

---

## Características Principais

- **Event Sourcing:** Cada alteração na lista de espera é registrada como um evento imutável em ledger distribuído.
- **Rede Permissionada:** Três organizações consorciadas no canal `lista-espera`: CetRjMSP (CET-RJ), CetSpMSP (CET-SP) e SntMSP (SNT Nacional como auditor), num orderer da organização de infraestrutura do CEFET (CefetMSP).
- **Privacidade e LGPD:** Pacientes identificados exclusivamente por pseudônimos criptográficos (HMAC-SHA256). Dados pessoais sensíveis não trafegam e não são gravados na blockchain.
- **Consultas Temporais Determinísticas:** Reconstrução do estado exato da lista e da posição do paciente em qualquer data passada via consultas de histórico.
- **Portal de Auditoria e Transparência:** Interface web com auditoria temporal, filtro por CET (CET-RJ e CET-SP), filtro por órgão, busca direta por RGCT ou pseudônimo e botão de cópia rápida.
- **Política de Endosso:** Transações submetidas pelas CETs exigem validação e endosso mandatório do SNT (`AND('SntMSP.peer', OR('CetRjMSP.peer','CetSpMSP.peer'))`).
- **Integração Não-Invasiva:** Atua como camada auxiliar receptora das movimentações já registradas pelo sistema legado do SNT.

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
├── api/            # API REST em Express/TypeScript e integracao Fabric Gateway
├── simulador/      # Simulador de eventos de movimentacao do SNT
├── portal/         # Interface web para consulta publica de pacientes e lista
├── rede/           # Scripts da rede Fabric: rede comum do CEFET (CA e orderer) e projetos (ver rede/README.md)
├── chaincode/      # Smart contract de movimentacao em TypeScript
└── docs/           # Contrato de interfaces (contrato.md) e Coleção Postman (postman_collection.json)
```

### Divisão de Responsabilidades

| Módulo | Descrição | Responsável |
|---|---|---|
| Rede Fabric (`lista-espera`) | Topologia da rede com 3 organizações, peers, orderer Raft e Fabric CA | Vinicius Maçulo |
| Chaincode `movimentacao` | Smart contract para validação de autoria e persistência no CouchDB | Vinicius Maçulo |
| API REST Central | Ingestão de eventos, autenticação de CETs e interface com o gateway Fabric | Kevin Perrout |
| Simulador do SNT | Geração de cenários de movimentação e envio com validação de idempotência | Kevin Perrout |
| Portal de Consulta | Interface web para consulta de status por pseudônimo e por data | Kevin Perrout |
| Contrato de Integração | Especificação formal de dados e interfaces em `docs/contrato.md` | Ambos |

---

## Requisitos de Ambiente

- **Linux / WSL 2** (Ubuntu 22.04 / 24.04 LTS ou Debian 12)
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

> **Dica:** Se o servidor também for hospedar a rede Fabric (nós peers e orderer da Pessoa A), passe o parâmetro `./setup.sh --fabric` para baixar adicionalmente os binários do Fabric 2.5.16 e as imagens oficiais.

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

**1. Na máquina da rede:** rede no ar, chaincode instalado e os certificados que a aplicação precisa (ver `rede/README.md`).

```bash
rede/cefet/1-preparar-maquina.sh
rede/cefet/2-subir-ca.sh
rede/cefet/3-subir-orderer.sh
rede/projeto/1-organizacoes.sh lista-espera
rede/projeto/2-canal.sh lista-espera
rede/projeto/3-peers.sh lista-espera
rede/projeto/4-chaincode.sh lista-espera

# Só o User1 e o certificado de TLS do peer de cada organização, num arquivo
rede/projeto/exportar-certificados.sh lista-espera
```

**2. Na máquina da aplicação:** copiar o arquivo `~/projetos/lista-espera/aplicacao-lista-espera.tar.gz` da máquina da rede (por exemplo, com `scp`) e abrir:

```bash
mkdir -p ~/projetos/lista-espera
tar -xzf aplicacao-lista-espera.tar.gz -C ~/projetos/lista-espera
rm aplicacao-lista-espera.tar.gz
```

**3. Na máquina da aplicação, na raiz do repositório:** o arquivo `.env` com o IP da máquina da rede e os tokens das CETs.

```bash
cp .env.exemplo .env
nano .env        # IP_REDE e os dois tokens (gerados com: openssl rand -hex 32)
```

**4. API ligada à rede e simulador** (o segundo arquivo do Compose troca só o que muda):

```bash
docker compose -f docker-compose.yml -f docker-compose.fabric.yml up -d --build api

# Conferir: o modo deve ser FABRIC_REAL
curl http://localhost:3000/health

# Enviar os 100 eventos do simulador para a rede (cada evento espera o bloco, cerca de 2 s)
docker compose build simulador
docker compose -f docker-compose.yml -f docker-compose.fabric.yml run --rm simulador
```

O `docker-compose.fabric.yml`:
- aponta os nomes `peer0.cetrj`, `peer0.cetsp` e `peer0.snt` para o `IP_REDE` do `.env` (`extra_hosts`). O certificado TLS de cada peer foi emitido para esse nome;
- exige os tokens das CETs no `.env`: com a rede real, os tokens de desenvolvimento não valem;
- monta a pasta `~/projetos/lista-espera/organizacoes` (certificados e chaves) **só para leitura**. Essa pasta fica fora do repositório e nunca vai para o Git;
- sobe o `configtxlator` (imagem oficial `hyperledger/fabric-tools`), usado pelo botão "Ver na blockchain".

Quem assina cada operação:

| Operação | Identidade | Peer usado |
|---|---|---|
| `POST /eventos` com token da CET-RJ | `User1` da CetRjMSP (CET-RJ) | `peer0.cetrj`, endosso da CET-RJ e do SNT |
| `POST /eventos` com token da CET-SP | `User1` da CetSpMSP (CET-SP) | `peer0.cetsp`, endosso da CET-SP e do SNT |
| Consultas do portal e `/fabric/...` | `User1` da SntMSP (SNT) | `peer0.snt` |

Se a rede for derrubada e subida de novo, os certificados mudam: exporte e copie de novo (passos 1 e 2) e reinicie a API (`docker compose -f docker-compose.yml -f docker-compose.fabric.yml restart api`).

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

A coleção completa de requisições para o **Postman** (com 21 chamadas estruturadas em pastas e testes automatizados) está em `docs/postman_collection.json`.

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

---

## Endpoints da API

A especificação completa está documentada em `docs/contrato.md` e no Swagger UI (`/api-docs`).

| Método | Endpoint | Autenticação | Descrição |
|---|---|---|---|
| `GET` | `/health` | Aberto | Status operacional da API e modo de execução |
| `POST` | `/eventos` | `Bearer <token>` | Grava uma movimentação no ledger (retorna HTTP 201). Recusa duplicatas com HTTP 409 |
| `GET` | `/pacientes/:pseudonimo/historico` | Aberto | Histórico de movimentações e status do paciente até data limite |
| `GET` | `/lista?data=AAAA-MM-DD` | Aberto | Lista de pacientes ordenada na data informada |
| `GET` | `/fabric/transacoes/:txId` | Aberto | Transação como está no peer do SNT (JSON do `configtxlator`). Só com a rede real |
| `GET` | `/fabric/transacoes/:txId/bloco` | Aberto | Bloco que contém a transação |
| `GET` | `/fabric/transacoes/:txId/bruto` | Aberto | Bytes originais da transação (`.pb`) |
| `GET` | `/fabric/blocos/:numero` | Aberto | Bloco pelo número (com `previous_hash` e `data_hash`) |
| `GET` | `/fabric/blocos/:numero/bruto` | Aberto | Bytes originais do bloco (`.pb`) |
| `GET` | `/fabric/canal` | Aberto | Altura do canal e hash do último bloco |

---

## Segurança e Privacidade

- **Dados Sintéticos:** Todos os eventos, pacientes e transações gerados no simulador são fictícios.
- **Isolamento de Credenciais:** Certificados criptográficos, chaves privadas e arquivos de variáveis de ambiente (`.env`) são ignorados pelo controle de versão.
- **Idempotência:** Requisições repetidas com o mesmo `idEventoOrigem` são rejeitadas com `409 Conflict`, evitando inconsistências decorrentes de falhas de rede.

---

## Autores

- [**Kevin Perrout**](https://github.com/kevinperrout)
- [**Vinicius Maçulo**](https://github.com/viniciusmaculo)
- **Instituição:** CEFET/RJ - Campus Nova Friburgo
- **Curso:** Bacharelado em Sistemas de Informação
