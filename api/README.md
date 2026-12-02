# API REST (`api/`)

API em Node.js 22, TypeScript e Express que faz a ponte entre o simulador/portal e a rede Hyperledger Fabric (`@hyperledger/fabric-gateway` sobre gRPC com TLS). Também serve o portal público estático na porta `3000` e a documentação interativa OpenAPI 3.0 em `/api-docs`.

## Arquivos principais

- `src/servidor.ts` — inicialização do Express, Swagger UI e entrega dos arquivos de `portal/`
- `src/config.ts` — leitura das variáveis de ambiente e configuração das CETs (`CETS` em JSON ou por central)
- `src/validacao.ts` — validação de formato, datas ISO 8601 UTC e *whitelist* de campos
- `src/fabric.ts` — conexão real com os peers da rede Fabric via gRPC/TLS
- `src/fabricTestes.ts` — implementação em memória para desenvolvimento e testes sem subir contêineres
- `src/configtxlator.ts` — decodificação de transações e blocos (`.pb` → JSON) via `qscc` e `configtxlator`
- `src/rotas/` — rotas de gravação (`eventos.ts`), consultas públicas (`consultas.ts`) e auditoria na blockchain (`blockchain.ts`)
- `src/validacao.test.ts`, `src/fabric.test.ts` e `testar-rotas.js` — testes unitários (25) e de integração

## Como rodar

```bash
cd api
npm install
cp .env.exemplo .env

npm test          # 25 testes unitários (sem precisar da rede Fabric)
npm run dev       # servidor local em http://localhost:3000
npm run test:rotas
```

A especificação completa das rotas e códigos de erro está em [`docs/contrato.md`](../docs/contrato.md) e em `http://localhost:3000/api-docs`.
