[![Hyperledger Fabric](https://img.shields.io/badge/Hyperledger_Fabric-2.5_LTS-2F3134?style=for-the-badge&logo=hyperledger&logoColor=white)](https://hyperledger-fabric.readthedocs.io/en/release-2.5/)
[![Swagger](https://img.shields.io/badge/Swagger-OpenAPI_3.0-85EA2D?style=for-the-badge&logo=swagger&logoColor=black)](http://localhost:3000/api-docs)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Node.js](https://img.shields.io/badge/Node.js-20+_LTS-5FA04E?style=for-the-badge&logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![Docker](https://img.shields.io/badge/Docker-WSL2_Ubuntu_24.04-2496ED?style=for-the-badge&logo=docker&logoColor=white)](https://www.docker.com/)

# Rastreabilidade e Auditoria do SNT com Hyperledger Fabric

> Camada complementar baseada em Event Sourcing e blockchain permissionada (Hyperledger Fabric 2.5 LTS) para prover transparência, imutabilidade e auditoria temporal à lista de espera de transplantes do Sistema Nacional de Transplantes (SNT).

Trabalho de Conclusão de Curso (TCC) em Sistemas de Informação — **CEFET/RJ (Campus Nova Friburgo)**.  
**Orientador:** Prof. Nilson Mori Lazarin

---

## Características Principais

- **Event Sourcing:** Cada alteração na lista de espera é registrada como um evento imutável em ledger distribuído.
- **Rede Permissionada:** Três organizações consorciadas no canal `lista-espera`: Org1 (CET-RJ), Org2 (CET-SP) e Org3 (SNT Nacional como auditor).
- **Privacidade e LGPD:** Pacientes identificados exclusivamente por pseudônimos criptográficos (HMAC-SHA256). Dados pessoais sensíveis não trafegam e não são gravados na blockchain.
- **Consultas Temporais Determinísticas:** Reconstrução do estado exato da lista e da posição do paciente em qualquer data passada via consultas de histórico.
- **Política de Endosso:** Transações submetidas pelas CETs exigem validação e endosso mandatório do SNT (`AND('Org3MSP.peer', OR('Org1MSP.peer','Org2MSP.peer'))`).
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
 ┌─────────────────────┐   GET /pacientes/:id/historico                 │ (@hyperledger/fabric-gateway)
 │   Portal Público    │   GET /lista?data=...                          ▼
 │  (Consulta Cidadão) │ ─────────────────────────────────> ┌────────────────────────┐
 └─────────────────────┘                                    │  Rede Fabric (Canal)   │
                                                            │  - Peer Org1 (CET-RJ)  │
                                                            │  - Peer Org2 (CET-SP)  │
                                                            │  - Peer Org3 (SNT)     │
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
├── network/        # Configuracao da rede Fabric, CA e Orderer (Pessoa A)
├── chaincode/      # Smart contract de movimentacao em TypeScript (Pessoa A)
└── docs/           # Contrato de interfaces e integracao entre camadas
```

### Divisão de Responsabilidades

| Módulo | Descrição | Responsável |
|---|---|---|
| Rede Fabric (`lista-espera`) | Topologia da rede com 3 organizações, peers, orderer Raft e Fabric CA | Vinicius Maçulo (Pessoa A) |
| Chaincode `movimentacao` | Smart contract para validação de autoria e persistência no CouchDB | Vinicius Maçulo (Pessoa A) |
| API REST Central | Ingestão de eventos, autenticação de CETs e interface com o gateway Fabric | Kevin Perrout (Pessoa B) |
| Simulador do SNT | Geração de cenários de movimentação e envio com validação de idempotência | Kevin Perrout (Pessoa B) |
| Portal de Consulta | Interface web para consulta de status por pseudônimo e por data | Kevin Perrout (Pessoa B) |
| Contrato de Integração | Especificação formal de dados e interfaces em `docs/contrato.md` | Ambos |

---

## Requisitos de Ambiente

- **Linux / WSL 2** (Ubuntu 24.04 LTS)
- **Docker e Docker Compose**
- **Node.js** (v20+ LTS) e **npm**
- **Hyperledger Fabric** v2.5.16 LTS e **Fabric CA** v1.5.15

---

## Executando os Serviços

### 1. API REST

A API possui dois modos de execução no arquivo `.env`:
- `USAR_FABRIC_FALSO=true`: Executa com ledger simulado em memória (desenvolvimento e testes locais).
- `USAR_FABRIC_FALSO=false`: Conecta aos peers da rede Fabric via gRPC com TLS e certificados X.509.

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

---

## Segurança e Privacidade

- **Dados Sintéticos:** Todos os eventos, pacientes e transações gerados no simulador são fictícios.
- **Isolamento de Credenciais:** Certificados criptográficos, chaves privadas e arquivos de variáveis de ambiente (`.env`) são ignorados pelo controle de versão.
- **Idempotência:** Requisições repetidas com o mesmo `idEventoOrigem` são rejeitadas com `409 Conflict`, evitando inconsistências decorrentes de falhas de rede.

---

## Autores

- **Kevin Perrout** — [GitHub](https://github.com/kevinperrout)
- **Vinicius Maçulo** — [GitHub](https://github.com/viniciusmaculo)
- **Instituição:** CEFET/RJ — Campus Nova Friburgo
- **Curso:** Bacharelado em Sistemas de Informação
