# Resultados dos Experimentos

Este diretório resume os resultados coletados nas máquinas virtuais do laboratório da **UFCIRJ - Campus Nova Friburgo** (antigo CEFET/RJ), utilizados no Capítulo 6 da monografia.

## Ambiente dos experimentos

| Máquina virtual | Papel | Configuração |
|---|---|---|
| `hyperledgefabricserver` | Rede Hyperledger Fabric 2.5.16 LTS (CAs, peers, CouchDB e orderer) | Debian 13, 4 vCPUs, 7,8 GiB RAM, 32 GB disco, Docker 29.9.3 |
| `blockchaintransplantes` | Aplicação (API REST, portal, `configtxlator` e simulador) | Debian 13, 4 vCPUs, 3,8 GiB RAM, 32 GB disco, Docker 29.9.3 |

- **Montagem da rede do zero (scripts de `rede/`):** 1 min 50 s, deixando 17 contêineres no ar (rede comum + canais `lista-espera` e `exemplo`) e certificados exportados para a aplicação.

---

## 1. Carga funcional ponta a ponta (22/11/2026)

- **Simulador (`100` eventos / `36` pacientes em `6` órgãos):** todos os 100 eventos (36 inclusões, 32 suspensões, 24 reativações e 8 remoções) gravados com HTTP `201`.
- **Estado reconstruído em `18/11/2026`:** 36 pacientes (24 `ATIVO`, 4 `SUSPENSO` e 8 `REMOVIDO`: 4 por transplante e 4 por óbito). Em data intermediária (`30/09/2026`): 28 pacientes (26 ativos e 2 suspensos).
- **Idempotência e transição inválida:** reenvio da carga devolveu 100 respostas HTTP `409` (`EVENTO_DUPLICADO`) em `3,94 s`, e tentativa de reativar paciente removido devolveu HTTP `422` (`TRANSICAO_INVALIDA`), ambos recusados no endosso sem gerar bloco.

---

## 2. Garantias da rede e entrada/saída de organização (22/11/2026)

| Verificação | Ação executada | Resultado observado |
|---|---|---|
| Credenciamento de CET | `User1@snt` tentou credenciar `CET-RJ` | Recusado no endosso (`CET_NAO_AUTORIZADA`) |
| Credenciamento de CET | `Admin@snt` credenciou `CET-RJ` e `CET-SP` | Gravado nos blocos `5` e `6` (endosso SNT + CET-RJ) |
| Política de endosso (Teste 1) | `User1@cetrj` enviou evento só com endosso de `peer0.cetrj` | Bloco `107` gravado como inválido (`validationCode = 10`, `ENDORSEMENT_POLICY_FAILURE`); estado inalterado |
| Política de endosso (Teste 2) | `User1@snt` tentou gravar evento em nome de CET | Recusado no endosso (`CET_NAO_AUTORIZADA`); nada enviado ao orderer |
| Isolamento entre canais | `ExemploMSP` pediu bloco `0` de `lista-espera` (e `CetRjMSP` pediu bloco `0` de `exemplo`) | Recusados com `FORBIDDEN` |
| Entrada e saída da CET-MG | Inclusão da `CetMgMSP` no canal `lista-espera` (52 s), consulta do histórico, tentativa de gravação sem credenciamento e posterior remoção | Blocos `108` a `114`; consultou os mesmos 36 pacientes, teve gravação recusada (`CET_NAO_AUTORIZADA`) e perdeu acesso após saída (`FORBIDDEN`) |

---

## 3. Desempenho de gravação — `POST /eventos` (28/11/2026)

Parâmetros do canal `lista-espera`: `BatchTimeout = 2s` e `MaxMessageCount = 10`.

- **Um remetente sequencial (carga de 100 eventos):** `210,89 s` (22/11) e `212,65 s` (28/11) — cerca de `2,1 s/evento` (`~0,47 tx/s`), pois cada bloco fecha pelo tempo limite de `2 s`.
- **Curva com 1 a 50 remetentes simultâneos (`testes/benchmark-desempenho.js`, ~20 s por etapa, 3.545 inclusões válidas e 0 erros):**

| Remetentes | Gravadas | Erros | Vazão (tx/s) | Média (ms) | p50 (ms) | p95 (ms) | Blocos | Tx/bloco |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | 9 | 0 | 0,45 | 2.225,0 | 2.084,8 | 2.748,0 | 9 | 1,00 |
| 5 | 50 | 0 | 2,35 | 2.130,6 | 2.130,1 | 2.158,7 | 10 | 5,00 |
| 10 | 740 | 0 | 36,79 | 271,6 | 266,7 | 330,3 | 74 | 10,00 |
| 20 | 906 | 0 | 40,81 | 457,6 | 443,2 | 554,8 | 91 | 9,96 |
| 30 | 920 | 0 | 45,02 | 661,4 | 657,1 | 857,0 | 92 | 10,00 |
| 50 | 920 | 0 | 44,60 | 1.105,2 | 1.098,0 | 1.414,8 | 92 | 10,00 |

---

## 4. Desempenho de reconstrução histórica (28/11/2026)

Consultas medidas na data de corte `2026-11-30` (`20` repetições em `100` eventos; `15` nas demais etapas, após 2 consultas de aquecimento):

| Eventos no ledger | Altura do canal | `ListaNaData` (todos) média / p95 (ms) | `ListaNaData` (`RIM`) média / p95 (ms) | `LinhaDoTempo` média / p95 (ms) | Sucesso |
|---:|---:|---:|---:|---:|---:|
| 100 | 107 | 72,1 / 75,9 | 69,2 / 75,2 | 72,8 / 78,8 | 20/20 (100%) |
| 3.645 | 475 | 2.522,5 / 2.659,3 | 2.473,9 / 2.716,8 | 2.509,6 / 2.630,6 | 15/15 (100%) |
| 4.545 | 565 | 3.049,9 / 3.293,3 | 3.086,3 / 3.268,3 | 3.054,1 / 3.227,7 | 15/15 (100%) |
| 13.545 | 1.465 | Falha (8×500, 7×503) | Falha (9×500, 6×503) | Falha (6×500, 9×503) | 0/15 (0%) |

O tempo médio cresce linearmente em torno de `0,67 ms` por evento lido no CouchDB até esbarrar no limite de `5 s` configurado na API (`evaluateOptions`) com 13.545 eventos.
