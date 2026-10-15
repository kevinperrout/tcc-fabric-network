# Contrato de Dados e Interfaces — TCC 2

> **Documento Oficial de Integração entre Camadas**  
> **Versão:** 1.0 (Provisória combinada) — 15/10/2026  
> **Pessoa A (Vinicius Maçulo):** Rede Hyperledger Fabric e Chaincode `movimentacao`  
> **Pessoa B (Kevin Perrout):** API REST, Simulador do SNT e Portal de Consulta Pública  
>
> *Nota: Qualquer alteração neste contrato precisa ser combinada e aprovada por ambas as partes.*

---

## 1. O Evento de Movimentação (Simulador -> API -> Chaincode)

O evento representa cada alteração na lista de espera enviada originalmente pelo SNT às Centrais Estaduais de Transplantes (CETs).

### 1.1 Exemplo do JSON:

```json
{
  "idEventoOrigem": "SNT-000981",
  "paciente": "7f3a91c4e2b0a1d4f8b2c9e7a6d3f2e1c0b9a8f7e6d5c4b3a2f1e0d9c8b7a6f5",
  "tipo": "SUSPENSAO",
  "cet": "CET-RJ",
  "dataOcorrencia": "2026-03-15T13:42:00Z",
  "sequencia": 2,
  "posicao": null,
  "motivo": null
}
```

### 1.2 Dicionário de Campos:

| Campo | Tipo | Obrigatório | Descrição / Regra |
|---|---|---|---|
| `idEventoOrigem` | `string` | Sim | Identificador único da movimentação gerado no SNT (ex: `"SNT-000981"`). Utilizado para garantir **idempotência**: se for reenviado, é recusado como duplicata. |
| `paciente` | `string` | Sim | Pseudônimo criptográfico do paciente (SHA-256 do identificador real + segredo). Nunca contém dados reais (nome/CPF/RGCT). |
| `tipo` | `string` | Sim | Tipo de movimentação. Valores aceitos: `INCLUSAO`, `SUSPENSAO`, `REATIVACAO`, `MUDANCA_POSICAO`, `REMOCAO`. |
| `cet` | `string` | Sim | Identifica a CET responsável: `"CET-RJ"` ou `"CET-SP"`. |
| `dataOcorrencia` | `string` | Sim | Timestamp no formato **ISO 8601 em UTC**, terminando obrigatoriamente com `"Z"` (ex: `"2026-03-15T13:42:00Z"`). Essencial para ordenação temporal determinística. |
| `sequencia` | `number` | Sim | Inteiro sequencial das movimentações do paciente (1, 2, 3...). Permite auditar se houve perda de eventos anteriores. |
| `posicao` | `number` | Condicional | Obrigatório apenas quando `tipo == "MUDANCA_POSICAO"` (ex: `4`). Em outros tipos, deve ser omitido ou `null`. |
| `motivo` | `string` | Condicional | Obrigatório apenas quando `tipo == "REMOCAO"`. Valores válidos: `"transplante"` ou `"obito"`. |

### 1.3 Regras de Transição de Status do Paciente:

A partir do tipo do evento, o status resultante do paciente no *World State* é derivado da seguinte forma:

* `INCLUSAO` -> Paciente torna-se **`ATIVO`** (com posição inicial atribuída).
* `SUSPENSAO` -> Paciente torna-se **`SUSPENSO`** (mantém o histórico, mas não concorre a órgãos naquele intervalo).
* `REATIVACAO` -> Paciente retorna ao status **`ATIVO`**.
* `MUDANCA_POSICAO` -> Atualiza a posição na fila; **mantém o status atual**.
* `REMOCAO` -> Paciente torna-se **`REMOVIDO`** com o respectivo motivo registrado.

---

## 2. Funções do Chaincode `movimentacao` (Camada da Pessoa A)

O chaincode roda dentro dos peers do Fabric e é invocado pela API por meio do Fabric Gateway SDK.

| Função | Tipo de Chamada | Parâmetros | Retorno Esperado | Descrição |
|---|---|---|---|---|
| `RegistrarMovimentacao` | `submitTransaction` | `eventoJSON: string` | `{ txId: string, timestamp: string }` | Valida se a organização que assinou corresponde à CET indicada no evento. Recusa `idEventoOrigem` duplicado. Grava o evento imutável e atualiza o estado atual do paciente. |
| `LinhaDoTempo` | `evaluateTransaction` | `pseudonimo: string` | `EventoGravado[]` | Consulta todos os eventos do paciente especificado, ordenados cronologicamente. |
| `ListaNaData` | `evaluateTransaction` | `dataISO: string` | `PacienteEstado[]` | Retorna a composição da lista de espera (pacientes ativos, suspensos e removidos) com o estado reconstruído na data/hora informada. |

---

## 3. Endpoints da API REST (Camada da Pessoa B)

A API é a porta de entrada externa HTTP. Ela autentica a CET de origem, valida os dados e chama o chaincode.

### 3.1 `POST /eventos`
Recebe uma nova movimentação do SNT/CET para gravação no ledger.

* **Cabeçalho obrigatório:** `Authorization: Bearer <token_cet>`  
  *(A API mapeia o token para saber se a requisição veio da CET-RJ ou CET-SP e seleciona o certificado digital correspondente para assinar a transação).*
* **Corpo (Body):** JSON do evento (Seção 1.1).
* **Códigos de Resposta HTTP:**
  * `201 Created`: Gravado com sucesso no ledger. Retorna `{ txId: string, status: "GRAVADO" }`.
  * `400 Bad Request`: Payload fora do padrão ou campos inválidos. Retorna `{ erro: string, detalhes: string[] }`.
  * `401 Unauthorized`: Token ausente ou inválido.
  * `409 Conflict`: Evento com esse `idEventoOrigem` já gravado anteriormente.
  * `503 Service Unavailable`: Falha de comunicação com a rede Fabric após as tentativas automáticas.

### 3.2 `GET /pacientes/:pseudonimo/historico?data=AAAA-MM-DD`
Retorna a linha do tempo e o status do paciente até a data especificada.

* **Parâmetros:**
  * `:pseudonimo` (URL path): Pseudônimo do paciente.
  * `data` (Query param, opcional): Data limite em formato `AAAA-MM-DD` (ou ISO 8601). Se omitido, retorna até o presente.
* **Retorno (200 OK):**
  ```json
  {
    "paciente": "7f3a91c4e2b0...",
    "statusNaData": "ATIVO",
    "posicaoNaData": 3,
    "eventos": [
      {
        "idEventoOrigem": "SNT-000120",
        "tipo": "INCLUSAO",
        "cet": "CET-RJ",
        "dataOcorrencia": "2026-01-10T10:00:00Z",
        "sequencia": 1,
        "txId": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
      }
    ]
  }
  ```

### 3.3 `GET /lista?data=AAAA-MM-DD`
Retorna a lista de espera reconstruída na data informada.

* **Parâmetros:**
  * `data` (Query param, obrigatório): Data de corte `AAAA-MM-DD`.
* **Retorno (200 OK):** Lista de pacientes com suas respectivas posições e status naquele dia.

---

## 4. Estrutura de Chaves no World State (CouchDB)

Para referência de implementação no chaincode e no simulador em memória:

1. **Estado Atual do Paciente:**  
   Chave: `PAC#<pseudonimo>`  
   Valor: `{ pseudonimo, status, posicao, ultimaSequencia, ultimoEventoId, atualizadoEm }`
2. **Registro Imutável de Evento:**  
   Chave: `PAC#<pseudonimo>#<idEventoOrigem>`  
   Valor: `{ ...dadosDoEvento, txId, gravadoEm }`
