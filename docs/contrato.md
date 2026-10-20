# Contrato de Dados e Interfaces — TCC 2

> **Documento Oficial de Integração entre Camadas**  
> **Versão:** 1.3 (Regras de integridade, códigos de erro e LinhaDoTempo com data) — 18/10/2026  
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
  "dataOcorrencia": "2026-03-15T13:42:00.000Z",
  "sequencia": 2,
  "motivo": null
}
```

### 1.2 Dicionário de Campos:

| Campo | Tipo | Obrigatório | Descrição / Regra |
|---|---|---|---|
| `idEventoOrigem` | `string` | Sim | Identificador único da movimentação gerado no SNT (ex: `"SNT-000981"`). Só letras, números e hífen, até 64 caracteres (`^[A-Za-z0-9-]{1,64}$`). Utilizado para garantir **idempotência**: se for reenviado, é recusado como duplicata (`409 Conflict`). |
| `paciente` | `string` | Sim | Pseudônimo criptográfico do paciente (HMAC-SHA256 do identificador com um segredo), em hexadecimal minúsculo com exatamente 64 caracteres (`^[0-9a-f]{64}$`). Conferir o formato impede que um dado real (nome/CPF/RGCT) entre no ledger dentro deste campo. |
| `tipo` | `string` | Sim | Tipo de movimentação. Valores aceitos: `INCLUSAO`, `SUSPENSAO`, `REATIVACAO`, `REMOCAO`. *(O tipo `MUDANCA_POSICAO` foi descontinuado na v1.2)*. |
| `cet` | `string` | Sim | Identifica a CET responsável: `"CET-RJ"` ou `"CET-SP"`. |
| `dataOcorrencia` | `string` | Sim | Timestamp no formato **ISO 8601 em UTC com milissegundos**, no padrão estrito `AAAA-MM-DDTHH:MM:SS.sssZ` (ex: `"2026-03-15T13:42:00.000Z"`). Rejeita datas impossíveis (sem rollover) e formatos incompletos. |
| `sequencia` | `number` | Sim | Inteiro sequencial das movimentações do paciente (1, 2, 3...). Permite auditar se houve perda de eventos anteriores. |
| `motivo` | `string` | Condicional | Obrigatório apenas quando `tipo == "REMOCAO"`. Valores válidos: `"transplante"` ou `"obito"`. Em outros tipos, deve ser omitido ou `null`. |

> **Regra de Segurança e Whitelist (v1.2):** A API e o Chaincode aceitam exclusivamente os campos listados acima. Qualquer campo adicional (ex: `nomeReal`, `cpf`, `posicao`) é rejeitado na validação com `400 Bad Request` para assegurar conformidade com a LGPD e a imutabilidade do ledger.

### 1.3 Regras de Transição de Status do Paciente:

A partir do tipo do evento, o status resultante do paciente no *World State* é derivado da seguinte forma:

* `INCLUSAO` -> Paciente torna-se **`ATIVO`**. A `dataOcorrencia` deste evento torna-se a `dataInclusao` permanente do paciente.
* `SUSPENSAO` -> Paciente torna-se **`SUSPENSO`** (mantém o histórico, mas não concorre a órgãos naquele intervalo; sua posição fica nula).
* `REATIVACAO` -> Paciente retorna ao status **`ATIVO`** e retoma sua posição relativa por tempo de espera correspondente à sua `dataInclusao`.
* `REMOCAO` -> Paciente torna-se **`REMOVIDO`** com o respectivo motivo registrado (`"transplante"` ou `"obito"`). Sai da lista de concorrência ativa.

---

## 2. Regra de Posição na Fila por Tempo de Espera (Decisão de Modelo v1.2)

No SNT real, não há uma fila única estática: para cada doador, a Central de Transplantes ranqueia compatibilidade biológica e gravidade clínica, usando a antiguidade de cadastro apenas como critério de desempate.

Na nossa Prova de Conceito (PoC), a posição pública não é mais enviada externamente, sendo **calculada deterministicamente** pelas funções `ListaNaData` e `LinhaDoTempo` diretamente do ledger:

1. **Apenas pacientes `ATIVO`** na data/corte consultada recebem número de posição (1º, 2º, 3º...).
2. **Ordem de espera:** Ordenados crescentemente por `dataInclusao` (a `dataOcorrencia` do evento `INCLUSAO`). O paciente há mais tempo esperando fica na frente.
3. **Critério de desempate determinístico:** Em caso de empate exato no milissegundo da `dataInclusao`, desempata lexicograficamente pelo `idEventoOrigem` do evento de inclusão.
4. **Paciente Suspenso:** Não recebe posição (`posicao: null`, exibido como `"-"` no portal). Ao ser reativado, retoma sua posição natural derivada da sua `dataInclusao` original.
5. **Paciente Removido:** Sai da contagem de espera ativa (`posicao: null`). Todos os pacientes posteriores sobem uma posição automaticamente, sem gerar novos eventos.

---

## 3. Funções do Chaincode `movimentacao` (Camada da Pessoa A)

O chaincode roda dentro dos peers do Fabric e é invocado pela API por meio do Fabric Gateway SDK.

| Função | Tipo de Chamada | Parâmetros | Retorno Esperado | Descrição |
|---|---|---|---|---|
| `RegistrarMovimentacao` | `submitTransaction` | `eventoJSON: string` | `{ txId: string, timestamp: string }` | Valida se a organização que assinou corresponde à CET indicada. Recusa `idEventoOrigem` duplicado. Valida estritamente campos do contrato e data ISO. Grava o evento imutável com `docType: "evento"` e atualiza o paciente consolidado com `docType: "paciente"`. |
| `LinhaDoTempo` | `evaluateTransaction` | `pseudonimo: string, dataISO: string` | `HistoricoPaciente` ou `null` | Eventos do paciente até a data informada, em ordem cronológica, com o status e a posição calculados naquela data (mesmo formato da resposta 200 da Seção 4.2). `dataISO` vazio (`""`) significa sem limite. Devolve `null` se não houver eventos até a data (a API responde 404). |
| `ListaNaData` | `evaluateTransaction` | `dataISO: string` | `PacienteEstado[]` | Reconstrói a composição da lista de espera na data informada, calculando posições para os ativos pela regra da Seção 2. |

### 3.1 Regras de integridade do `RegistrarMovimentacao` (v1.3)

O chaincode confere tudo sozinho, sem depender da validação da API, porque o que entra no ledger não pode ser apagado. São regras de consistência dos dados, não regras médicas (compatibilidade e prioridade continuam com o SNT).

1. **Formato:** só os campos da Seção 1.2, com os tipos e formatos de lá (incluindo `paciente`, `idEventoOrigem` e `dataOcorrencia`).
2. **CET de quem assina:** a CET do evento precisa ser a organização que assinou a transação (Org1MSP = CET-RJ, Org2MSP = CET-SP).
3. **Duplicata:** `idEventoOrigem` já gravado é recusado.
4. **Transições válidas:**
   * `INCLUSAO`: só para paciente que ainda não existe, com `sequencia` 1;
   * `SUSPENSAO`: só se o paciente estiver `ATIVO`;
   * `REATIVACAO`: só se estiver `SUSPENSO`;
   * `REMOCAO`: se estiver `ATIVO` ou `SUSPENSO`;
   * nenhum evento depois de `REMOVIDO`.
5. **CET do paciente:** o paciente pertence à CET que fez a `INCLUSAO`; outra CET não pode movimentá-lo. Transferência entre estados fica como limitação declarada da PoC.
6. **Sequência:** `sequencia` precisa ser exatamente a anterior + 1 (garante que nenhum evento se perdeu no meio).
7. **Ordem das datas:** a `dataOcorrencia` não pode ser anterior à do último evento do paciente.

### 3.2 Códigos de erro do chaincode (v1.3)

Toda mensagem de erro do chaincode começa com um código fixo seguido de `:`. A API lê o código e escolhe a resposta HTTP:

| Código no início da mensagem | Regras da Seção 3.1 | HTTP na API |
|---|---|---|
| `DADOS_INVALIDOS:` | 1 | `400 Bad Request` |
| `CET_NAO_AUTORIZADA:` | 2 | `403 Forbidden` |
| `EVENTO_DUPLICADO:` | 3 | `409 Conflict` |
| `TRANSICAO_INVALIDA:` | 4 a 7 | `422 Unprocessable Entity` |

O chaincode falso da API (`fabricFalso.ts`) segue as mesmas regras e os mesmos códigos.

### 3.3 Estrutura de Retorno `PacienteEstado` (devolvido por `ListaNaData`):

```json
[
  {
    "paciente": "7f3a91c4e2b0a1d4f8b2c9e7a6d3f2e1c0b9a8f7e6d5c4b3a2f1e0d9c8b7a6f5",
    "cet": "CET-RJ",
    "status": "ATIVO",
    "posicao": 1,
    "motivoRemocao": null,
    "ultimoEvento": "SNT-EVT-0001",
    "dataInclusao": "2026-01-10T09:30:00.000Z"
  }
]
```

A API consome esse array e o envelopa na resposta com `{ dataConsulta, totalPacientes, pacientes: PacienteEstado[] }`.

---

## 4. Endpoints da API REST (Camada da Pessoa B)

A API é a porta de entrada externa HTTP. Ela autentica a CET de origem, valida os dados e chama o chaincode.

### 4.1 `POST /eventos`
Recebe uma nova movimentação do SNT/CET para gravação no ledger.

* **Cabeçalho obrigatório:** `Authorization: Bearer <token_cet>`  
  *(A API mapeia o token para saber se a requisição veio da CET-RJ ou CET-SP e seleciona o certificado digital correspondente para assinar a transação).*
* **Corpo (Body):** JSON do evento (Seção 1.1).
* **Códigos de Resposta HTTP:**
  * `201 Created`: Gravado com sucesso no ledger. Retorna `{ txId: string, status: "GRAVADO", idEventoOrigem: string, cet: string, timestamp: string }`.
  * `400 Bad Request`: Payload fora do padrão, campos desconhecidos ou data inválida. Retorna `{ erro: string, detalhes: string[] }`.
  * `401 Unauthorized`: Token ausente ou inválido.
  * `403 Forbidden`: Token da CET autenticada difere da CET indicada no corpo do evento.
  * `409 Conflict`: Evento com esse `idEventoOrigem` já gravado anteriormente (idempotência).
  * `422 Unprocessable Entity`: Movimentação incompatível com a situação do paciente (regras 4 a 7 da Seção 3.1). Retorna `{ erro: string, mensagem: string, idEventoOrigem: string }`.
  * `503 Service Unavailable`: Falha de comunicação com a rede Fabric após as tentativas automáticas.

### 4.2 `GET /pacientes/:pseudonimo/historico?data=AAAA-MM-DD`
Retorna a linha do tempo, a posição calculada e o status do paciente até a data especificada.

* **Parâmetros:**
  * `:pseudonimo` (URL path): Pseudônimo do paciente (64 caracteres hexadecimais).
  * `data` (Query param, opcional): Data limite em formato `AAAA-MM-DD` (ou ISO 8601). Se omitido, retorna até o presente.
* **Códigos de Resposta:**
  * `200 OK`:
    ```json
    {
      "paciente": "7f3a91c4e2b0...",
      "statusNaData": "ATIVO",
      "posicaoNaData": 1,
      "motivoRemocao": null,
      "dataInclusao": "2026-01-10T09:30:00.000Z",
      "eventos": [
        {
          "idEventoOrigem": "SNT-EVT-0001",
          "tipo": "INCLUSAO",
          "cet": "CET-RJ",
          "dataOcorrencia": "2026-01-10T09:30:00.000Z",
          "sequencia": 1,
          "txId": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
        }
      ]
    }
    ```
  * `400 Bad Request`: Pseudônimo fora do formato (64 caracteres hexadecimais) ou parâmetro de data malformado.
  * `404 Not Found`: Nenhum evento encontrado para o paciente até a data de corte informada.

### 4.3 `GET /lista?data=AAAA-MM-DD`
Retorna a lista de espera reconstruída na data informada, com as posições calculadas.

* **Parâmetros:**
  * `data` (Query param, obrigatório): Data de corte `AAAA-MM-DD` (ou ISO 8601).
* **Códigos de Resposta:**
  * `200 OK`:
    ```json
    {
      "dataConsulta": "2026-03-15",
      "totalPacientes": 36,
      "pacientes": [
        {
          "paciente": "7f3a91c4e2b0...",
          "cet": "CET-RJ",
          "status": "ATIVO",
          "posicao": 1,
          "motivoRemocao": null,
          "ultimoEvento": "SNT-EVT-0001",
          "dataInclusao": "2026-01-10T09:30:00.000Z"
        }
      ]
    }
    ```
  * `400 Bad Request`: Parâmetro `data` ausente ou com formato de data inválido.

---

## 5. Estrutura de Chaves no World State (CouchDB)

Para permitir consultas ricas (Rich Queries via Mango Queries no CouchDB) e separar os documentos de forma eficiente, cada documento no ledger inclui o campo discriminador `docType`:

1. **Estado Atual do Paciente:**  
   * **Chave:** `PAC#<pseudonimo>`  
   * **Valor:** `{ docType: "paciente", pseudonimo, cet, status, motivoRemocao, dataInclusao, ultimaSequencia, ultimaDataOcorrencia, ultimoEventoId, atualizadoEm }`  
   * `cet` é a CET que fez a inclusão (regra 5) e `ultimaDataOcorrencia` serve para a regra 7.
2. **Registro Imutável de Evento:**  
   * **Chave:** `PAC#<pseudonimo>#<idEventoOrigem>`  
   * **Valor:** `{ docType: "evento", ...dadosDoEvento, txId, gravadoEm }`
3. **Marcador do idEventoOrigem:**  
   * **Chave:** `EVT#<idEventoOrigem>`  
   * **Valor:** `{ docType: "marcador", paciente }`  
   * Garante a regra 3 (duplicata) para qualquer paciente, sem precisar de consulta rica dentro da gravação.

> `atualizadoEm` e `gravadoEm` vêm do horário da transação no Fabric (igual em todos os peers), nunca do relógio do computador.

> **Nota Técnica CouchDB:** O atributo `docType` viabiliza índices declarativos (no chaincode: `chaincode/movimentacao/META-INF/statedb/couchdb/indexes/indiceEventoData.json`) e consultas com seletores específicos como `{"selector": {"docType": "evento", "dataOcorrencia": {"$lte": dataLimite}}}` sem interferir com os documentos de estado consolidado (`docType: "paciente"`).
