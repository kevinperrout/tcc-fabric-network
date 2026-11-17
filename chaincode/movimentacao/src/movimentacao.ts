// Chaincode "movimentacao": grava e consulta as movimentações da lista de espera.
//
// Este arquivo é a parte que conversa com o ledger (ler e gravar chaves).
// As regras em si ficam em regras.ts.
//
// Chaves usadas no world state (contrato, seção 5):
//   PAC#<pseudonimo>                    -> resumo atual do paciente (docType "paciente")
//   PAC#<pseudonimo>#<idEventoOrigem>   -> cada evento, gravado uma vez e nunca mais alterado (docType "evento")
//   EVT#<idEventoOrigem>                -> marcador para recusar o mesmo idEventoOrigem duas vezes
//   CET#<mspId>                         -> cadastro da CET credenciada pelo SNT (docType "cet")
//   SIGLA#<sigla>                       -> índice para impedir sigla ativa em duas organizações (docType "siglaCet")

import { Context, Contract } from 'fabric-contract-api';
import {
  CadastroCet,
  CetCadastrada,
  EstadoPaciente,
  EventoGravado,
  FORMATO_PSEUDONIMO,
  IndiceSiglaCet,
  conferirAdminSnt,
  conferirCetDeQuemAssinou,
  conferirIntegridade,
  erro,
  lerEvento,
  limiteDaConsulta,
  montarHistorico,
  montarLista,
  novoEstado,
  validarDadosCredenciamento,
  validarMspId,
} from './regras';

// ---------------------------------------------------------------------------
// Funções de apoio (fora da classe para não virarem transações do chaincode)
// ---------------------------------------------------------------------------

function chavePaciente(pseudonimo: string): string {
  return `PAC#${pseudonimo}`;
}

function chaveEvento(pseudonimo: string, idEventoOrigem: string): string {
  return `PAC#${pseudonimo}#${idEventoOrigem}`;
}

function chaveMarcador(idEventoOrigem: string): string {
  return `EVT#${idEventoOrigem}`;
}

function chaveCet(mspId: string): string {
  return `CET#${mspId}`;
}

function chaveSigla(sigla: string): string {
  return `SIGLA#${sigla}`;
}

// Grava um objeto como JSON no world state
async function gravar(ctx: Context, chave: string, valor: object): Promise<void> {
  await ctx.stub.putState(chave, Buffer.from(JSON.stringify(valor)));
}

// Lê uma chave do world state. Devolve null se a chave não existir.
async function ler<T>(ctx: Context, chave: string): Promise<T | null> {
  const bytes = await ctx.stub.getState(chave);
  if (!bytes || bytes.length === 0) {
    return null;
  }
  return JSON.parse(Buffer.from(bytes).toString('utf8')) as T;
}

// Percorre o resultado de uma consulta do Fabric (um "iterador") e devolve os valores numa lista
async function lerTudo<T>(iterador: any): Promise<T[]> {
  const valores: T[] = [];
  let resultado = await iterador.next();
  while (!resultado.done) {
    valores.push(JSON.parse(Buffer.from(resultado.value.value).toString('utf8')) as T);
    resultado = await iterador.next();
  }
  await iterador.close();
  return valores;
}

// Todos os eventos de um paciente.
// As chaves dos eventos começam com "PAC#<pseudonimo>#", então uma busca por faixa de chaves basta.
// ("￿" é o maior caractere possível: a faixa pega tudo que começa com o prefixo.)
async function eventosDoPaciente(ctx: Context, pseudonimo: string): Promise<EventoGravado[]> {
  const inicio = `PAC#${pseudonimo}#`;
  const iterador = await ctx.stub.getStateByRange(inicio, `${inicio}￿`);
  return lerTudo<EventoGravado>(iterador);
}

// Todos os eventos (de todos os pacientes) com dataOcorrencia até o limite.
// É uma "consulta rica" no CouchDB, que usa o índice da pasta META-INF.
// Consultas ricas só podem ser usadas em funções de leitura (o Fabric não confere o resultado delas
// de novo na hora de gravar o bloco), por isso só ListaNaData e LinhaDoTempo usam esta função.
async function eventosAteData(ctx: Context, limite: string): Promise<EventoGravado[]> {
  const consulta = {
    selector: {
      docType: 'evento',
      dataOcorrencia: { $lte: limite },
    },
    use_index: ['_design/indiceEventoDataDoc', 'indiceEventoData'],
  };
  const iterador = await ctx.stub.getQueryResult(JSON.stringify(consulta));
  return lerTudo<EventoGravado>(iterador);
}

// ---------------------------------------------------------------------------
// O contrato (cada função pública vira uma transação que a API pode chamar)
// ---------------------------------------------------------------------------

export class MovimentacaoContrato extends Contract {
  constructor() {
    super('Movimentacao');
  }

  // Grava uma movimentação vinda da API. Chamada com submitTransaction.
  // Devolve { txId, timestamp }.
  async RegistrarMovimentacao(ctx: Context, eventoJSON: string): Promise<string> {
    // Regra 1: formato (só os campos do contrato, com os formatos certos)
    const evento = lerEvento(eventoJSON);

    // Regra 2: a organização que assinou precisa ser uma CET credenciada e ativa correspondente ao evento
    const msp = ctx.clientIdentity.getMSPID();
    const cadastroCet = await ler<CadastroCet>(ctx, chaveCet(msp));
    conferirCetDeQuemAssinou(evento, msp, cadastroCet);

    // Regra 3: o mesmo idEventoOrigem não pode ser gravado duas vezes
    // (o marcador EVT# vale para qualquer paciente, por isso não basta olhar a chave do evento)
    if ((await ler(ctx, chaveMarcador(evento.idEventoOrigem))) !== null) {
      throw erro('EVENTO_DUPLICADO', `idEventoOrigem ${evento.idEventoOrigem} já foi gravado`);
    }

    // Regras 4 a 7: o evento combina com a situação atual do paciente?
    const estadoAtual = await ler<EstadoPaciente>(ctx, chavePaciente(evento.paciente));
    conferirIntegridade(evento, estadoAtual);

    // Dados da transação: vêm do Fabric e são iguais em todos os peers.
    // Nunca usar new Date() aqui: cada peer teria um horário diferente e a transação seria recusada.
    const txId = ctx.stub.getTxID();
    const agora = ctx.stub.getDateTimestamp().toISOString();

    // Grava o evento (chave nova, nunca mais alterada)
    const eventoGravado: EventoGravado = {
      docType: 'evento',
      ...evento,
      txId,
      gravadoEm: agora,
    };
    await gravar(ctx, chaveEvento(evento.paciente, evento.idEventoOrigem), eventoGravado);

    // Grava o marcador do idEventoOrigem e o novo resumo do paciente
    await gravar(ctx, chaveMarcador(evento.idEventoOrigem), { docType: 'marcador', paciente: evento.paciente });
    await gravar(ctx, chavePaciente(evento.paciente), novoEstado(estadoAtual, evento, agora));

    // Avisa quem estiver "escutando" a rede (por exemplo, a API) que houve uma movimentação
    ctx.stub.setEvent('MovimentacaoRegistrada', Buffer.from(JSON.stringify({ txId, idEventoOrigem: evento.idEventoOrigem })));

    return JSON.stringify({ txId, timestamp: agora });
  }

  // Linha do tempo de um paciente até a data (dataISO vazia = sem limite). Chamada com evaluateTransaction.
  // Devolve o histórico ou "null" se não houver eventos até a data.
  async LinhaDoTempo(ctx: Context, pseudonimo: string, dataISO: string): Promise<string> {
    if (!FORMATO_PSEUDONIMO.test(pseudonimo)) {
      throw erro('DADOS_INVALIDOS', 'pseudônimo deve ter 64 caracteres hexadecimais minúsculos');
    }
    const limite = limiteDaConsulta(dataISO);

    const eventos = await eventosDoPaciente(ctx, pseudonimo);
    if (eventos.length === 0) {
      return JSON.stringify(null);
    }

    // A posição depende dos outros pacientes, então montamos a lista da mesma data
    const lista = montarLista(await eventosAteData(ctx, limite), limite);
    return JSON.stringify(montarHistorico(eventos, lista, limite));
  }

  // Lista de espera como estava na data (AAAA-MM-DD ou data completa). Chamada com evaluateTransaction.
  // Devolve PacienteEstado[]; a API coloca dentro de { dataConsulta, totalPacientes, pacientes }.
  async ListaNaData(ctx: Context, dataISO: string, orgaoFiltro?: string): Promise<string> {
    // Aqui a data é obrigatória (a lista "sem data" não faz sentido para a API)
    if (dataISO === '') {
      throw erro('DADOS_INVALIDOS', 'informe a data da consulta');
    }
    const limite = limiteDaConsulta(dataISO);
    const eventos = await eventosAteData(ctx, limite);
    return JSON.stringify(montarLista(eventos, limite, orgaoFiltro));
  }

  // Credencia uma organização como CET autorizada a registrar eventos.
  // Restrita ao administrador do SNT (SntMSP com atributo hf.Type == "admin").
  async CredenciarCet(ctx: Context, mspId: string, sigla: string): Promise<string> {
    conferirAdminSnt(ctx.clientIdentity.getMSPID(), ctx.clientIdentity.getAttributeValue('hf.Type'));
    validarDadosCredenciamento(mspId, sigla);

    const indiceSigla = await ler<IndiceSiglaCet>(ctx, chaveSigla(sigla));
    if (indiceSigla !== null && indiceSigla.mspId !== mspId) {
      const donaAtual = await ler<CadastroCet>(ctx, chaveCet(indiceSigla.mspId));
      if (donaAtual !== null && donaAtual.ativa) {
        throw erro('DADOS_INVALIDOS', `a sigla ${sigla} já pertence a outra organização (${indiceSigla.mspId})`);
      }
    }

    const cadastroAtual = await ler<CadastroCet>(ctx, chaveCet(mspId));
    if (cadastroAtual !== null && cadastroAtual.ativa && cadastroAtual.sigla !== sigla) {
      throw erro('DADOS_INVALIDOS', `a organização ${mspId} já está ativa como ${cadastroAtual.sigla}; descredencie antes`);
    }

    const txId = ctx.stub.getTxID();
    const agora = ctx.stub.getDateTimestamp().toISOString();

    const cadastro: CadastroCet = {
      docType: 'cet',
      mspId,
      sigla,
      ativa: true,
      atualizadoEm: agora,
    };
    const indice: IndiceSiglaCet = {
      docType: 'siglaCet',
      sigla,
      mspId,
    };

    await gravar(ctx, chaveCet(mspId), cadastro);
    await gravar(ctx, chaveSigla(sigla), indice);
    ctx.stub.setEvent('CetCredenciada', Buffer.from(JSON.stringify({ txId, mspId, sigla })));

    return JSON.stringify({ txId, mspId, sigla, ativa: true, timestamp: agora });
  }

  // Descredencia uma CET (ativa = false), impedindo novas gravações sem apagar o histórico.
  // Restrita ao administrador do SNT (SntMSP com atributo hf.Type == "admin").
  async DescredenciarCet(ctx: Context, mspId: string): Promise<string> {
    conferirAdminSnt(ctx.clientIdentity.getMSPID(), ctx.clientIdentity.getAttributeValue('hf.Type'));
    validarMspId(mspId);

    const cadastroAtual = await ler<CadastroCet>(ctx, chaveCet(mspId));
    if (cadastroAtual === null) {
      throw erro('DADOS_INVALIDOS', `a organização ${mspId} não está cadastrada como CET`);
    }

    const txId = ctx.stub.getTxID();
    const agora = ctx.stub.getDateTimestamp().toISOString();

    const atualizado: CadastroCet = {
      ...cadastroAtual,
      ativa: false,
      atualizadoEm: agora,
    };

    await gravar(ctx, chaveCet(mspId), atualizado);
    ctx.stub.setEvent('CetDescredenciada', Buffer.from(JSON.stringify({ txId, mspId, sigla: cadastroAtual.sigla })));

    return JSON.stringify({ txId, mspId, sigla: cadastroAtual.sigla, ativa: false, timestamp: agora });
  }

  // Lista todas as CETs cadastradas no ledger (ativas e inativas). Chamada com evaluateTransaction.
  async ListarCets(ctx: Context): Promise<string> {
    const iterador = await ctx.stub.getStateByRange('CET#', 'CET$');
    const cets = await lerTudo<CadastroCet>(iterador);
    const retorno: CetCadastrada[] = cets.map(({ mspId, sigla, ativa, atualizadoEm }) => ({
      mspId,
      sigla,
      ativa,
      atualizadoEm,
    }));
    return JSON.stringify(retorno);
  }
}
