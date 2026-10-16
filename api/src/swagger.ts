// Especificacao OpenAPI 3.0 para a documentacao interativa do Swagger UI
export const especificacaoSwagger = {
  openapi: '3.0.0',
  info: {
    title: 'API SNT-Fabric — Camada de Rastreabilidade e Auditoria',
    version: '1.0.0',
    description: `
**Trabalho de Conclusão de Curso (TCC 2) — Sistemas de Informação (CEFET/RJ)**  
**Autores:** Kevin Perrout & Vinicius Maçulo  
**Orientador:** Prof. Nilson Mori Lazarin  

Esta API atua como **camada complementar** ao Sistema Nacional de Transplantes (SNT).  
O sistema oficial do SNT continua operando normalmente; quando uma movimentação é registrada lá, 
o SNT dispara uma chamada HTTP para esta API, que valida as regras de negócio e persiste o evento 
de forma imutável na rede blockchain **Hyperledger Fabric**.
    `,
  },
  servers: [
    {
      url: 'http://localhost:3000',
      description: 'Servidor Local de Desenvolvimento',
    },
  ],
  tags: [
    {
      name: 'Movimentações (SNT -> Ledger)',
      description: 'Endpoints de ingestão chamados pelo SNT/CETs para gravação imutável no ledger',
    },
    {
      name: 'Consultas Públicas',
      description: 'Endpoints de leitura e auditoria temporal do World State (CouchDB)',
    },
    {
      name: 'Sistema',
      description: 'Healthcheck e monitoramento do modo de operação',
    },
  ],
  paths: {
    '/eventos': {
      post: {
        tags: ['Movimentações (SNT -> Ledger)'],
        summary: 'Grava uma nova movimentação do SNT na rede Fabric',
        description: `
Recebe uma movimentação de paciente gerada pelo SNT e grava na blockchain utilizando o certificado digital da CET correspondente.

**Tokens de teste disponíveis:**
* CET-RJ: \`token-cet-rj-secreto-dev\`
* CET-SP: \`token-cet-sp-secreto-dev\`
        `,
        security: [{ BearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/EventoInput' },
              examples: {
                inclusao: {
                  summary: 'Exemplo: Inclusão de Paciente',
                  value: {
                    idEventoOrigem: 'SNT-000101',
                    paciente: '7f3a91c4e2b0a1d4f8b2c9e7a6d3f2e1c0b9a8f7e6d5c4b3a2f1e0d9c8b7a6f5',
                    tipo: 'INCLUSAO',
                    cet: 'CET-RJ',
                    dataOcorrencia: '2026-03-01T10:00:00.000Z',
                    sequencia: 1,
                    posicao: 5,
                  },
                },
                suspensao: {
                  summary: 'Exemplo: Suspensão de Paciente',
                  value: {
                    idEventoOrigem: 'SNT-000102',
                    paciente: '7f3a91c4e2b0a1d4f8b2c9e7a6d3f2e1c0b9a8f7e6d5c4b3a2f1e0d9c8b7a6f5',
                    tipo: 'SUSPENSAO',
                    cet: 'CET-RJ',
                    dataOcorrencia: '2026-03-10T14:30:00.000Z',
                    sequencia: 2,
                  },
                },
                remocao: {
                  summary: 'Exemplo: Remoção por Transplante',
                  value: {
                    idEventoOrigem: 'SNT-000103',
                    paciente: '7f3a91c4e2b0a1d4f8b2c9e7a6d3f2e1c0b9a8f7e6d5c4b3a2f1e0d9c8b7a6f5',
                    tipo: 'REMOCAO',
                    cet: 'CET-RJ',
                    dataOcorrencia: '2026-03-15T08:00:00.000Z',
                    sequencia: 3,
                    motivo: 'transplante',
                  },
                },
              },
            },
          },
        },
        responses: {
          201: {
            description: 'Movimentação gravada com sucesso na blockchain',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/RespostaGravacao' },
              },
            },
          },
          400: {
            description: 'Dados inválidos ou em desacordo com o contrato',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/RespostaErro' },
              },
            },
          },
          401: {
            description: 'Token de autenticação ausente ou inválido',
          },
          403: {
            description: 'Token de CET não autorizado para o estado do evento',
          },
          409: {
            description: 'Conflito / Evento duplicado (idEventoOrigem já existente)',
          },
          503: {
            description: 'Rede Hyperledger Fabric temporariamente indisponível',
          },
        },
      },
    },
    '/pacientes/{pseudonimo}/historico': {
      get: {
        tags: ['Consultas Públicas'],
        summary: 'Consulta a linha do tempo histórica de um paciente',
        description: 'Retorna todas as movimentações imutáveis do paciente e seu status calculado na data limite informada.',
        parameters: [
          {
            name: 'pseudonimo',
            in: 'path',
            required: true,
            description: 'Pseudônimo criptográfico do paciente (hash SHA-256)',
            schema: { type: 'string' },
            example: '7f3a91c4e2b0a1d4f8b2c9e7a6d3f2e1c0b9a8f7e6d5c4b3a2f1e0d9c8b7a6f5',
          },
          {
            name: 'data',
            in: 'query',
            required: false,
            description: 'Data limite para consulta temporal (formato AAAA-MM-DD ou ISO 8601)',
            schema: { type: 'string' },
            example: '2026-03-05',
          },
        ],
        responses: {
          200: {
            description: 'Histórico e status do paciente retornados com sucesso',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/LinhaDoTempoResposta' },
              },
            },
          },
          404: {
            description: 'Nenhuma movimentação encontrada para o pseudônimo até a data',
          },
          500: {
            description: 'Erro interno ao consultar o ledger',
          },
        },
      },
    },
    '/lista': {
      get: {
        tags: ['Consultas Públicas'],
        summary: 'Reconstrói e lista o estado da fila de transplantes em uma data',
        description: 'Permite auditar retroativamente a composição exata da lista de espera em qualquer dia do passado.',
        parameters: [
          {
            name: 'data',
            in: 'query',
            required: true,
            description: 'Data de corte para a reconstrução (formato AAAA-MM-DD)',
            schema: { type: 'string' },
            example: '2026-03-15',
          },
        ],
        responses: {
          200: {
            description: 'Composição da lista na data informada',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/ListaResposta' },
              },
            },
          },
          400: {
            description: 'Parâmetro obrigatório "data" ausente',
          },
          500: {
            description: 'Erro interno ao consultar o World State',
          },
        },
      },
    },
    '/health': {
      get: {
        tags: ['Sistema'],
        summary: 'Healthcheck da API',
        description: 'Verifica se a API está online e informa se opera com o chaincode falso ou com a rede Fabric real.',
        responses: {
          200: {
            description: 'API online e operacional',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    status: { type: 'string', example: 'ONLINE' },
                    modo: { type: 'string', example: 'CHAINCODE_FALSO_MEMORIA' },
                    horario: { type: 'string', example: '2026-10-15T14:00:00.000Z' },
                  },
                },
              },
            },
          },
        },
      },
    },
  },
  components: {
    securitySchemes: {
      BearerAuth: {
        type: 'http',
        scheme: 'bearer',
        description: 'Informe o token Bearer da CET. (Ex: token-cet-rj-secreto-dev ou token-cet-sp-secreto-dev)',
      },
    },
    schemas: {
      EventoInput: {
        type: 'object',
        required: [
          'idEventoOrigem',
          'paciente',
          'tipo',
          'cet',
          'dataOcorrencia',
          'sequencia',
        ],
        properties: {
          idEventoOrigem: {
            type: 'string',
            description: 'Identificador único do evento no SNT (usado para idempotência)',
            example: 'SNT-000101',
          },
          paciente: {
            type: 'string',
            description: 'Pseudônimo do paciente (hash seguro)',
            example: '7f3a91c4e2b0a1d4f8b2c9e7a6d3f2e1c0b9a8f7e6d5c4b3a2f1e0d9c8b7a6f5',
          },
          tipo: {
            type: 'string',
            enum: ['INCLUSAO', 'SUSPENSAO', 'REATIVACAO', 'MUDANCA_POSICAO', 'REMOCAO'],
            description: 'Tipo da movimentação na lista',
            example: 'INCLUSAO',
          },
          cet: {
            type: 'string',
            enum: ['CET-RJ', 'CET-SP'],
            description: 'Central Estadual responsável pelo paciente',
            example: 'CET-RJ',
          },
          dataOcorrencia: {
            type: 'string',
            format: 'date-time',
            description: 'Data e hora da ocorrência no SNT em ISO 8601 UTC (terminando em Z)',
            example: '2026-03-01T10:00:00Z',
          },
          sequencia: {
            type: 'integer',
            minimum: 1,
            description: 'Número sequencial da movimentação do paciente',
            example: 1,
          },
          posicao: {
            type: 'integer',
            nullable: true,
            description: 'Posição na fila (obrigatório se tipo for MUDANCA_POSICAO)',
            example: 5,
          },
          motivo: {
            type: 'string',
            enum: ['transplante', 'obito'],
            nullable: true,
            description: 'Motivo da remoção (obrigatório se tipo for REMOCAO)',
            example: null,
          },
        },
      },
      RespostaGravacao: {
        type: 'object',
        properties: {
          status: { type: 'string', example: 'GRAVADO' },
          txId: {
            type: 'string',
            description: 'Identificador único da transação na blockchain (64 hex)',
            example: '78c9f3630ac34ff6acc8eb70ebe1fe1eebc8abb34ef1a95e24605eb87cbf32ae',
          },
          idEventoOrigem: { type: 'string', example: 'SNT-000101' },
          cet: { type: 'string', example: 'CET-RJ' },
          timestamp: { type: 'string', example: '2026-10-15T14:00:00.000Z' },
        },
      },
      LinhaDoTempoResposta: {
        type: 'object',
        properties: {
          paciente: { type: 'string' },
          statusNaData: {
            type: 'string',
            enum: ['ATIVO', 'SUSPENSO', 'REMOVIDO'],
            example: 'ATIVO',
          },
          posicaoNaData: { type: 'integer', nullable: true, example: 5 },
          motivoRemocao: { type: 'string', nullable: true, example: null },
          eventos: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                idEventoOrigem: { type: 'string' },
                tipo: { type: 'string' },
                cet: { type: 'string' },
                dataOcorrencia: { type: 'string' },
                sequencia: { type: 'integer' },
                posicao: { type: 'integer', nullable: true },
                txId: { type: 'string' },
                gravadoEm: { type: 'string' },
              },
            },
          },
        },
      },
      ListaResposta: {
        type: 'object',
        properties: {
          dataConsulta: { type: 'string', example: '2026-03-15' },
          totalPacientes: { type: 'integer', example: 1 },
          pacientes: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                paciente: { type: 'string' },
                status: { type: 'string', example: 'ATIVO' },
                posicao: { type: 'integer', nullable: true, example: 5 },
                motivoRemocao: { type: 'string', nullable: true },
                ultimoEvento: { type: 'string', example: 'SNT-000101' },
              },
            },
          },
        },
      },
      RespostaErro: {
        type: 'object',
        properties: {
          erro: { type: 'string' },
          mensagem: { type: 'string' },
          detalhes: {
            type: 'array',
            items: { type: 'string' },
          },
        },
      },
    },
  },
};
