# Testes e Benchmarks

Esta pasta reúne os scripts de teste de concorrência e de desempenho usados na avaliação do TCC 2, além do resumo de como rodar todas as suítes do projeto.

## 1. Testes unitários (sem subir a rede Fabric)

Ao todo são **43 testes automatizados** usando o runner nativo do Node.js (`node --test` via `tsx`):

| Módulo | Quantidade | O que confere | Comando |
|---|---:|---|---|
| `chaincode/movimentacao` | 15 | Inclusão, transições de estado, idempotência, posição por órgão, credenciamento/descredenciamento de CETs e bloqueio fora do perfil `Admin@snt` | `cd chaincode/movimentacao && npm test` |
| `api` | 25 | Whitelist de campos, validação de datas ISO 8601 UTC (sem ajuste automático de calendário), tradução de erros do Fabric Gateway, formato `CET-UF` e carga pela variável `CETS` | `cd api && npm test` |
| `simulador` | 3 | Cálculo determinístico do HMAC-SHA256, geração dos 100 eventos e posições finais esperadas | `cd simulador && npm test` |

## 2. Testes de rotas e coleção Postman

Com a API rodando em `http://localhost:3000`:

- **Script de integração de rotas:** `cd api && npm run test:rotas`
- **Coleção Postman (24 chamadas):** importe [`docs/postman_collection.json`](../docs/postman_collection.json) no Postman para testar todas as rotas e os códigos de erro do contrato (`400`, `401`, `403`, `409` e `422`).

## 3. Teste de concorrência (`testar-concorrencia.js`)

Simula quatro operadores (`CET-RJ` e `CET-SP`) enviando requisições em paralelo para `POST /eventos`, incluindo disputa sobre o mesmo paciente:

```bash
node testes/testar-concorrencia.js
```

## 4. Benchmark de desempenho (`benchmark-desempenho.js`)

Mede gravação sob concorrência (1 a 50 remetentes simultâneos) e tempo de reconstrução histórica (`ListaNaData` e `LinhaDoTempo`) com volumes crescentes de eventos no ledger. Lê `API_URL`, `TOKEN_CET_RJ`, `TOKEN_CET_SP` e `SEGREDO_PSEUDONIMO` do arquivo `.env` na raiz (ou usa os padrões de desenvolvimento) e salva os arquivos `.json` de saída em [`resultados/`](../resultados/).

```bash
# 1. Medir reconstrução no estado atual do ledger (ex.: após os 100 eventos do simulador)
node testes/benchmark-desempenho.js reconstrucao-atual

# 2. Curva de gravação com 1 a 50 remetentes simultâneos (20 s por etapa)
node testes/benchmark-desempenho.js gravacao --niveis=1,5,10,20,30,50 --duracao=20

# 3. Escala de reconstrução preenchendo o ledger até patamares maiores
node testes/benchmark-desempenho.js escala --alvos=4545,13545 --paralelo=20
```

Os resultados obtidos nas máquinas virtuais da instituição estão resumidos em [`resultados/README.md`](../resultados/README.md).
