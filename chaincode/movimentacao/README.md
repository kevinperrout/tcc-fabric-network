# Chaincode `movimentacao`

Chaincode em TypeScript (Hyperledger Fabric 2.5, `fabric-contract-api` 2.5.8) que grava e consulta as movimentações da lista de espera. As regras seguem o `docs/contrato.md` (v1.5).

## Arquivos

| Arquivo | O que tem |
|---|---|
| `src/regras.ts` | As regras, em funções que não dependem do ledger: formato do evento, credenciamento e conferência de CET, integridade, lista na data e linha do tempo |
| `src/movimentacao.ts` | O contrato com as transações de movimentação, consultas e credenciamento de CETs. Lê e grava no world state |
| `src/index.ts` | Diz ao Fabric qual é o contrato do pacote |
| `src/movimentacao.test.ts` | Testes com um ledger simulado em memória, sem precisar da rede |
| `META-INF/statedb/couchdb/indexes/indiceEventoData.json` | Índice do CouchDB usado na consulta por data |

## Transações

| Função | Como chamar | Retorno |
|---|---|---|
| `RegistrarMovimentacao(eventoJSON)` | `submitTransaction` | `{ txId, timestamp }` |
| `LinhaDoTempo(pseudonimo, dataISO)` | `evaluateTransaction` | Histórico do paciente até a data, ou `null`. `dataISO` vazio = sem limite |
| `ListaNaData(dataISO, orgaoFiltro)` | `evaluateTransaction` | Lista de pacientes na data, com a posição por tempo de espera |
| `CredenciarCet(mspId, sigla)` | `submitTransaction` (`Admin@snt`) | `{ txId, mspId, sigla, ativa, timestamp }` |
| `DescredenciarCet(mspId)` | `submitTransaction` (`Admin@snt`) | `{ txId, mspId, sigla, ativa, timestamp }` |
| `ListarCets()` | `evaluateTransaction` | Lista de CETs cadastradas (ativas e inativas) |

Erros começam com um código: `DADOS_INVALIDOS`, `CET_NAO_AUTORIZADA`, `EVENTO_DUPLICADO` ou `TRANSICAO_INVALIDA` (contrato, seção 3.2).

## Comandos

```bash
npm ci          # instala as dependências nas versões do package-lock.json
npm test        # roda os testes (sem rede)
npm run build   # compila para a pasta dist/ (necessário antes de instalar na rede)
```
