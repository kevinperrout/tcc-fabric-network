// Especificacao OpenAPI 3.0 para a documentacao interativa do Swagger UI
export const especificacaoSwagger = {
  openapi: '3.0.0',
  info: {
    title: 'API SNT-Fabric — Camada de Rastreabilidade e Auditoria',
    version: '1.5.0',
    description: `
**Trabalho de Conclusão de Curso (TCC 2) — Sistemas de Informação (UFCIRJ - Campus Nova Friburgo)**  
**Autores:** Kevin Perrout & Vinicius Maçulo  
**Orientador:** Prof. Nilson Mori Lazarin  

Esta API atua como **camada complementar** ao Sistema Nacional de Transplantes (SNT).  
O sistema oficial do SNT continua operando normalmente; quando uma movimentação é registrada lá, 
o SNT dispara uma chamada HTTP para esta API, que valida as regras de negócio e persiste o evento 
de forma imutável na rede blockchain **Hyperledger Fabric**.

**Atualizações v1.5:**
- Credenciamento dinâmico de CETs no ledger pelo administrador do SNT e rota de consulta pública \`GET /cets\`.
- Ligação da API à rede Hyperledger Fabric real (Fase 2) com chaveamento transparente via \`ledger.ts\`.
- Novas rotas de auditoria e verificação direta na blockchain (\`/fabric/...\`) integradas ao \`qscc\` e \`configtxlator\`.
- Regras de integridade estritas e códigos de erro oficiais (\`DADOS_INVALIDOS\`, \`CET_NAO_AUTORIZADA\`, \`EVENTO_DUPLICADO\`, \`TRANSICAO_INVALIDA\`).
- Posição calculada deterministicamente por tempo de espera (\`dataInclusao\`) diretamente do ledger.
- Whitelist estrita de campos para conformidade com a LGPD e validação rigorosa de datas ISO 8601 UTC.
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
    {
      name: 'Verificação na Blockchain',
      description:
        'Transações e blocos como estão guardados no peer do SNT. Os bytes vêm do qscc (chaincode de sistema do Fabric) ' +
        'e são convertidos para JSON pelo configtxlator (ferramenta oficial do Fabric), sem alteração pela API. ' +
        'Disponível apenas com a rede Fabric real (USAR_FABRIC_FALSO=false).',
    },
  ],
  paths: {
    '/eventos': {
      post: {
        tags: ['Movimentações (SNT -> Ledger)'],
        summary: 'Grava uma nova movimentação do SNT na rede Fabric (v1.2)',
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
                    orgao: 'RIM',
                    dataOcorrencia: '2026-10-01T10:00:00.000Z',
                    sequencia: 1,
                  },
                },
                suspensao: {
                  summary: 'Exemplo: Suspensão de Paciente',
                  value: {
                    idEventoOrigem: 'SNT-000102',
                    paciente: '7f3a91c4e2b0a1d4f8b2c9e7a6d3f2e1c0b9a8f7e6d5c4b3a2f1e0d9c8b7a6f5',
                    tipo: 'SUSPENSAO',
                    cet: 'CET-RJ',
                    orgao: 'RIM',
                    dataOcorrencia: '2026-10-10T14:30:00.000Z',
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
                    orgao: 'RIM',
                    dataOcorrencia: '2026-10-15T08:00:00.000Z',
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
            description: 'Dados inválidos, campos desconhecidos ou data inconsistente',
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
          422: {
            description: 'Movimentação incompatível com a situação do paciente (transição inválida, CET diferente da inclusão, sequência fora de ordem ou data anterior à do último evento)',
          },
          503: {
            description: 'Serviço indisponível ou rede Fabric inalcançável',
          },
        },
      },
    },
    '/pacientes/{pseudonimo}/historico': {
      get: {
        tags: ['Consultas Públicas'],
        summary: 'Consulta a linha do tempo do paciente',
        description: 'Retorna todos os eventos cronológicos registrados no ledger para o paciente especificado até a data limite informada.',
        parameters: [
          {
            name: 'pseudonimo',
            in: 'path',
            required: true,
            description: 'Pseudônimo criptográfico do paciente (64 caracteres hex)',
            schema: { type: 'string' },
            example: '7f3a91c4e2b0a1d4f8b2c9e7a6d3f2e1c0b9a8f7e6d5c4b3a2f1e0d9c8b7a6f5',
          },
          {
            name: 'data',
            in: 'query',
            required: false,
            description: 'Data limite para reconstrução do estado histórico (formato AAAA-MM-DD)',
            schema: { type: 'string' },
            example: '2026-10-15',
          },
        ],
        responses: {
          200: {
            description: 'Histórico cronológico retornado com sucesso',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/LinhaDoTempoResposta' },
              },
            },
          },
          400: {
            description: 'Pseudônimo fora do formato (64 hexadecimais) ou parâmetro data malformado',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/RespostaErro' },
              },
            },
          },
          404: {
            description: 'Nenhum evento registrado para o paciente até a data',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/RespostaErro' },
              },
            },
          },
        },
      },
    },
    '/lista': {
      get: {
        tags: ['Consultas Públicas'],
        summary: 'Consulta a lista de espera reconstruída em uma data',
        description: 'Reconstrói a lista completa de transplantes em uma determinada data de corte histórica com posições calculadas.',
        parameters: [
          {
            name: 'data',
            in: 'query',
            required: true,
            description: 'Data de corte para reconstrução (formato AAAA-MM-DD)',
            schema: { type: 'string' },
            example: '2026-10-15',
          },
          {
            name: 'orgao',
            in: 'query',
            required: false,
            description: 'Filtra os pacientes pelo órgão/tecido (RIM, FIGADO, CORACAO, PULMAO, PANCREAS, CORNEA)',
            schema: {
              type: 'string',
              enum: ['RIM', 'FIGADO', 'CORACAO', 'PULMAO', 'PANCREAS', 'CORNEA'],
            },
            example: 'RIM',
          },
        ],
        responses: {
          200: {
            description: 'Lista reconstruída retornada com sucesso',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/ListaResposta' },
              },
            },
          },
          400: {
            description: 'Parâmetro data ausente ou formato inválido',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/RespostaErro' },
              },
            },
          },
        },
      },
    },
    '/cets': {
      get: {
        tags: ['Consultas Públicas'],
        summary: 'Lista as CETs ativas credenciadas no ledger',
        description: 'Consulta o cadastro de Centrais Estaduais de Transplantes credenciadas pelo administrador do SNT.',
        responses: {
          200: {
            description: 'Lista de CETs ativas retornada com sucesso',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/CetsResposta' },
              },
            },
          },
          503: {
            description: 'Serviço indisponível ou rede Fabric inalcançável',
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
                    horario: { type: 'string', example: '2026-10-18T14:00:00.000Z' },
                  },
                },
              },
            },
          },
        },
      },
    },
    '/fabric/transacoes/{txId}': {
      get: {
        tags: ['Verificação na Blockchain'],
        summary: 'Transação no ledger (JSON do configtxlator)',
        description: 'Envelope assinado (proposta, endossos dos peers, leituras e escritas) e validationCode (0 = VALID).',
        parameters: [{ name: 'txId', in: 'path', required: true, description: 'Identificador da transação (64 caracteres hexadecimais)', schema: { type: 'string', example: 'd51423f8a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c' } }],
        responses: {
          200: { description: 'OK', content: { 'application/json': { schema: { type: 'object' } } } },
          400: { description: 'Parâmetro em formato inválido' },
          404: { description: 'Não encontrado no ledger' },
          503: { description: 'Rede Fabric indisponível ou API usando o chaincode falso' },
        },
      },
    },
    '/fabric/transacoes/{txId}/bruto': {
      get: {
        tags: ['Verificação na Blockchain'],
        summary: 'Bytes originais da transação',
        description: 'Arquivo .pb para conferir com: configtxlator proto_decode --type protos.ProcessedTransaction --input arquivo.pb',
        parameters: [{ name: 'txId', in: 'path', required: true, description: 'Identificador da transação (64 caracteres hexadecimais)', schema: { type: 'string', example: 'd51423f8a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c' } }],
        responses: {
          200: { description: 'OK', content: { 'application/octet-stream': { schema: { type: 'string', format: 'binary' } } } },
          400: { description: 'Parâmetro em formato inválido' },
          404: { description: 'Não encontrado no ledger' },
          503: { description: 'Rede Fabric indisponível ou API usando o chaincode falso' },
        },
      },
    },
    '/fabric/transacoes/{txId}/bloco': {
      get: {
        tags: ['Verificação na Blockchain'],
        summary: 'Bloco que contém a transação',
        description: 'Bloco inteiro (common.Block) com cabeçalho, transações e metadados.',
        parameters: [{ name: 'txId', in: 'path', required: true, description: 'Identificador da transação (64 caracteres hexadecimais)', schema: { type: 'string', example: 'd51423f8a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c' } }],
        responses: {
          200: { description: 'OK', content: { 'application/json': { schema: { type: 'object' } } } },
          400: { description: 'Parâmetro em formato inválido' },
          404: { description: 'Não encontrado no ledger' },
          503: { description: 'Rede Fabric indisponível ou API usando o chaincode falso' },
        },
      },
    },
    '/fabric/blocos/{numero}': {
      get: {
        tags: ['Verificação na Blockchain'],
        summary: 'Bloco pelo número',
        description: 'Cabeçalho (number, previous_hash, data_hash), transações e metadados (códigos de validação).',
        parameters: [{ name: 'numero', in: 'path', required: true, description: 'Número do bloco (0 = bloco de criação do canal)', schema: { type: 'integer', example: 9 } }],
        responses: {
          200: { description: 'OK', content: { 'application/json': { schema: { type: 'object' } } } },
          400: { description: 'Parâmetro em formato inválido' },
          404: { description: 'Não encontrado no ledger' },
          503: { description: 'Rede Fabric indisponível ou API usando o chaincode falso' },
        },
      },
    },
    '/fabric/blocos/{numero}/bruto': {
      get: {
        tags: ['Verificação na Blockchain'],
        summary: 'Bytes originais do bloco',
        description: 'Arquivo .pb para conferir com: configtxlator proto_decode --type common.Block --input arquivo.pb',
        parameters: [{ name: 'numero', in: 'path', required: true, description: 'Número do bloco (0 = bloco de criação do canal)', schema: { type: 'integer', example: 9 } }],
        responses: {
          200: { description: 'OK', content: { 'application/octet-stream': { schema: { type: 'string', format: 'binary' } } } },
          400: { description: 'Parâmetro em formato inválido' },
          404: { description: 'Não encontrado no ledger' },
          503: { description: 'Rede Fabric indisponível ou API usando o chaincode falso' },
        },
      },
    },
    '/fabric/canal': {
      get: {
        tags: ['Verificação na Blockchain'],
        summary: 'Altura do canal',
        description: 'Quantidade de blocos do canal e hash do último bloco (common.BlockchainInfo).',
        responses: {
          200: { description: 'OK', content: { 'application/json': { schema: { type: 'object' } } } },
          503: { description: 'Rede Fabric indisponível ou API usando o chaincode falso' },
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
            description: 'Pseudônimo do paciente (hash seguro HMAC-SHA256)',
            example: '7f3a91c4e2b0a1d4f8b2c9e7a6d3f2e1c0b9a8f7e6d5c4b3a2f1e0d9c8b7a6f5',
          },
          tipo: {
            type: 'string',
            enum: ['INCLUSAO', 'SUSPENSAO', 'REATIVACAO', 'REMOCAO'],
            description: 'Tipo da movimentação na lista',
            example: 'INCLUSAO',
          },
          cet: {
            type: 'string',
            pattern: '^CET-[A-Z]{2}$',
            description: 'Central Estadual responsável pelo paciente (sigla CET-UF credenciada pelo SNT)',
            example: 'CET-RJ',
          },
          orgao: {
            type: 'string',
            enum: ['RIM', 'FIGADO', 'CORACAO', 'PULMAO', 'PANCREAS', 'CORNEA'],
            description: 'Órgão ou tecido ao qual a movimentação pertence',
            example: 'RIM',
          },
          dataOcorrencia: {
            type: 'string',
            format: 'date-time',
            description: 'Data e hora da ocorrência no SNT em ISO 8601 UTC estrito (terminando em Z)',
            example: '2026-10-01T10:00:00.000Z',
          },
          sequencia: {
            type: 'integer',
            minimum: 1,
            description: 'Número sequencial da movimentação do paciente',
            example: 1,
          },
          motivo: {
            type: 'string',
            enum: ['transplante', 'obito'],
            nullable: true,
            description: 'Motivo da remoção (obrigatório se tipo for REMOCAO; proibido nos demais)',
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
          timestamp: { type: 'string', example: '2026-10-18T14:00:00.000Z' },
        },
      },
      LinhaDoTempoResposta: {
        type: 'object',
        properties: {
          paciente: { type: 'string' },
          orgao: {
            type: 'string',
            enum: ['RIM', 'FIGADO', 'CORACAO', 'PULMAO', 'PANCREAS', 'CORNEA'],
            example: 'RIM',
          },
          statusNaData: {
            type: 'string',
            enum: ['ATIVO', 'SUSPENSO', 'REMOVIDO'],
            example: 'ATIVO',
          },
          posicaoNaData: { type: 'integer', nullable: true, example: 1 },
          motivoRemocao: { type: 'string', nullable: true, example: null },
          dataInclusao: { type: 'string', example: '2026-08-10T09:30:00.000Z' },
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
                motivo: { type: 'string', nullable: true },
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
          dataConsulta: { type: 'string', example: '2026-10-15' },
          orgaoFiltro: {
            type: 'string',
            nullable: true,
            enum: ['RIM', 'FIGADO', 'CORACAO', 'PULMAO', 'PANCREAS', 'CORNEA'],
            example: 'RIM',
          },
          totalPacientes: { type: 'integer', example: 1 },
          pacientes: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                paciente: { type: 'string' },
                cet: { type: 'string', example: 'CET-RJ' },
                orgao: { type: 'string', example: 'RIM' },
                status: { type: 'string', example: 'ATIVO' },
                posicao: { type: 'integer', nullable: true, example: 1 },
                motivoRemocao: { type: 'string', nullable: true },
                ultimoEvento: { type: 'string', example: 'SNT-EVT-0001' },
                dataInclusao: { type: 'string', example: '2026-08-10T09:30:00.000Z' },
              },
            },
          },
        },
      },
      CetsResposta: {
        type: 'object',
        properties: {
          totalCets: { type: 'integer', example: 2 },
          cets: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                mspId: { type: 'string', example: 'CetRjMSP' },
                sigla: { type: 'string', example: 'CET-RJ' },
                ativa: { type: 'boolean', example: true },
                atualizadoEm: { type: 'string', example: '2026-11-17T10:00:00.000Z' },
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
