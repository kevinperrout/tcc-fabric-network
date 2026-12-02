# Simulador do SNT (`simulador/`)

Como não há acesso ao sistema real do SNT, este módulo gera e envia uma carga fixa de **100 movimentações fictícias** (agosto a novembro de 2026) para **36 pacientes** distribuídos pelos seis órgãos (`RIM`, `FIGADO`, `CORACAO`, `PULMAO`, `PANCREAS` e `CORNEA`) e pelas centrais `CET-RJ` e `CET-SP`.

## Perfis gerados

- **Inclusão simples:** 12 pacientes ativos (12 eventos)
- **Suspensão e reativação:** 8 pacientes (24 eventos)
- **Acompanhamento prolongado:** 8 pacientes com várias suspensões e reativações; 4 terminam ativos e 4 suspensos (36 eventos)
- **Remoções definitivas:** 8 pacientes removidos após movimentações intermediárias, sendo 4 por transplante e 4 por óbito (28 eventos)

Ao final da carga, o simulador reenvia de propósito o evento `SNT-EVT-0001` para verificar o bloqueio de duplicidade (`HTTP 409`).

## Como rodar

```bash
cd simulador
npm install
cp .env.exemplo .env

npm test    # 3 testes unitários dos cenários e do HMAC-SHA256
npm start   # envia os 100 eventos para a API configurada no .env
```
