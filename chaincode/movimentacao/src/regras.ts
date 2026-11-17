// Regras do chaincode "movimentacao" (contrato v1.5).
//
// Este arquivo só tem funções "puras": recebem dados e devolvem dados, sem falar com o ledger.
// Assim dá para testar todas as regras sem precisar da rede Fabric.
// A parte que lê e grava no ledger fica em movimentacao.ts.

// ---------------------------------------------------------------------------
// Tipos (iguais aos do docs/contrato.md)
// ---------------------------------------------------------------------------

export type TipoEvento = 'INCLUSAO' | 'SUSPENSAO' | 'REATIVACAO' | 'REMOCAO';
export type Status = 'ATIVO' | 'SUSPENSO' | 'REMOVIDO';
export type Cet = string;
export type Motivo = 'transplante' | 'obito' | null;
export type TipoOrgao = 'RIM' | 'FIGADO' | 'CORACAO' | 'PULMAO' | 'PANCREAS' | 'CORNEA';

// Cadastro de uma CET credenciada no ledger (chave CET#<mspId>)
export interface CadastroCet {
  docType: 'cet';
  mspId: string;
  sigla: Cet;
  ativa: boolean;
  atualizadoEm: string;
}

// Índice para garantir que uma sigla ativa pertença a apenas uma organização (chave SIGLA#<sigla>)
export interface IndiceSiglaCet {
  docType: 'siglaCet';
  sigla: Cet;
  mspId: string;
}

// Retorno público do ListarCets (sem docType)
export interface CetCadastrada {
  mspId: string;
  sigla: Cet;
  ativa: boolean;
  atualizadoEm: string;
}

// O evento que chega da API
export interface Evento {
  idEventoOrigem: string;
  paciente: string;
  tipo: TipoEvento;
  cet: Cet;
  orgao: TipoOrgao;
  dataOcorrencia: string;
  sequencia: number;
  motivo: Motivo;
}

// O evento como fica gravado no ledger (chave PAC#<pseudonimo>#<idEventoOrigem>)
export interface EventoGravado extends Evento {
  docType: 'evento';
  txId: string;
  gravadoEm: string;
}

// O resumo do paciente (chave PAC#<pseudonimo>). É recalculado a cada evento.
export interface EstadoPaciente {
  docType: 'paciente';
  pseudonimo: string;
  cet: Cet; // CET que fez a inclusão (dona do paciente)
  orgao: TipoOrgao; // Órgão da lista em que o paciente foi cadastrado
  status: Status;
  motivoRemocao: Motivo;
  dataInclusao: string;
  ultimaSequencia: number;
  ultimaDataOcorrencia: string;
  ultimoEventoId: string;
  atualizadoEm: string;
}

// Uma linha da lista numa data (o que a ListaNaData devolve)
export interface PacienteEstado {
  paciente: string;
  cet: Cet;
  orgao: TipoOrgao;
  status: Status;
  posicao: number | null;
  motivoRemocao: Motivo;
  ultimoEvento: string;
  dataInclusao: string;
}

// O que a LinhaDoTempo devolve
export interface HistoricoPaciente {
  paciente: string;
  orgao: TipoOrgao;
  statusNaData: Status;
  posicaoNaData: number | null;
  motivoRemocao: Motivo;
  dataInclusao: string;
  eventos: Evento[];
}

// ---------------------------------------------------------------------------
// Erros
// ---------------------------------------------------------------------------

// Toda mensagem de erro começa com um código fixo (contrato, seção 3.2).
// A API lê esse código para escolher a resposta HTTP (400, 403, 409 ou 422).
export function erro(codigo: string, mensagem: string): Error {
  return new Error(`${codigo}: ${mensagem}`);
}

// ---------------------------------------------------------------------------
// Formatos aceitos
// ---------------------------------------------------------------------------

// Pseudônimo = HMAC-SHA256 em hexadecimal: exatamente 64 caracteres de 0-9 e a-f.
// Conferir isso impede que um nome ou CPF entre no ledger dentro do campo "paciente".
export const FORMATO_PSEUDONIMO = /^[0-9a-f]{64}$/;

// idEventoOrigem: só letras, números e hífen, até 64 caracteres (ex: SNT-EVT-0001).
export const FORMATO_ID_EVENTO = /^[A-Za-z0-9-]{1,64}$/;

// Data sempre no formato completo, com milissegundos e em UTC: 2026-03-15T13:42:00.000Z
const FORMATO_DATA = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

// Data só com o dia: 2026-03-15 (usada nas consultas)
const FORMATO_DIA = /^\d{4}-\d{2}-\d{2}$/;

// Sigla de CET no formato CET-UF (ex.: CET-RJ, CET-SP, CET-MG)
export const FORMATO_CET = /^CET-[A-Z]{2}$/;

// Identificador MSP da organização no Fabric (ex.: CetRjMSP, CetMgMSP)
export const FORMATO_MSP = /^[A-Za-z0-9]{1,60}MSP$/;

// Os únicos campos que um evento pode ter. Qualquer outro é recusado.
const CAMPOS_DO_EVENTO = ['idEventoOrigem', 'paciente', 'tipo', 'cet', 'orgao', 'dataOcorrencia', 'sequencia', 'motivo'];

const TIPOS: TipoEvento[] = ['INCLUSAO', 'SUSPENSAO', 'REATIVACAO', 'REMOCAO'];
export const ORGAOS: TipoOrgao[] = ['RIM', 'FIGADO', 'CORACAO', 'PULMAO', 'PANCREAS', 'CORNEA'];

// Confere se a data existe de verdade no calendário.
// Ex.: "2026-02-30T10:00:00.000Z" tem o formato certo, mas o JavaScript transforma em 2 de março.
// Por isso convertemos e comparamos: se o texto mudou, a data não existe.
export function dataValida(texto: unknown): boolean {
  if (typeof texto !== 'string' || !FORMATO_DATA.test(texto)) {
    return false;
  }
  const data = new Date(texto);
  return !isNaN(data.getTime()) && data.toISOString() === texto;
}

// ---------------------------------------------------------------------------
// Regra 1: formato do evento (DADOS_INVALIDOS)
// ---------------------------------------------------------------------------

// Lê o JSON que chegou e confere campo por campo.
// Devolve o evento montado só com os campos do contrato, sempre na mesma ordem.
// (A mesma ordem em todos os peers é importante: os peers precisam gerar exatamente o mesmo resultado.)
export function lerEvento(eventoJSON: string): Evento {
  let dados: any;
  try {
    dados = JSON.parse(eventoJSON);
  } catch {
    throw erro('DADOS_INVALIDOS', 'o evento não é um JSON válido');
  }
  if (!dados || typeof dados !== 'object' || Array.isArray(dados)) {
    throw erro('DADOS_INVALIDOS', 'o evento precisa ser um objeto JSON');
  }

  const problemas: string[] = [];

  for (const campo of Object.keys(dados)) {
    if (!CAMPOS_DO_EVENTO.includes(campo)) {
      problemas.push(`campo fora do contrato: ${campo}`);
    }
  }
  if (typeof dados.idEventoOrigem !== 'string' || !FORMATO_ID_EVENTO.test(dados.idEventoOrigem)) {
    problemas.push('idEventoOrigem deve ter só letras, números e hífen (até 64 caracteres)');
  }
  if (typeof dados.paciente !== 'string' || !FORMATO_PSEUDONIMO.test(dados.paciente)) {
    problemas.push('paciente deve ter 64 caracteres hexadecimais minúsculos');
  }
  if (!TIPOS.includes(dados.tipo)) {
    problemas.push(`tipo inválido: ${dados.tipo}`);
  }
  if (typeof dados.cet !== 'string' || !FORMATO_CET.test(dados.cet)) {
    problemas.push(`cet inválida: ${dados.cet}`);
  }
  if (!ORGAOS.includes(dados.orgao)) {
    problemas.push(`orgao inválido: ${dados.orgao}`);
  }
  if (!dataValida(dados.dataOcorrencia)) {
    problemas.push('dataOcorrencia deve estar no formato AAAA-MM-DDTHH:MM:SS.sssZ e existir no calendário');
  }
  if (!Number.isInteger(dados.sequencia) || dados.sequencia < 1) {
    problemas.push('sequencia deve ser um número inteiro maior ou igual a 1');
  }
  // O motivo só existe na REMOCAO
  const motivo = dados.motivo === undefined ? null : dados.motivo;
  if (dados.tipo === 'REMOCAO') {
    if (motivo !== 'transplante' && motivo !== 'obito') {
      problemas.push('na REMOCAO o motivo deve ser "transplante" ou "obito"');
    }
  } else if (motivo !== null) {
    problemas.push('motivo só pode ser informado na REMOCAO');
  }

  if (problemas.length > 0) {
    throw erro('DADOS_INVALIDOS', problemas.join('; '));
  }

  return {
    idEventoOrigem: dados.idEventoOrigem,
    paciente: dados.paciente,
    tipo: dados.tipo,
    cet: dados.cet,
    orgao: dados.orgao,
    dataOcorrencia: dados.dataOcorrencia,
    sequencia: dados.sequencia,
    motivo,
  };
}

// ---------------------------------------------------------------------------
// Regra 2 e governança: credenciamento pelo SNT e conferência da CET assinante (CET_NAO_AUTORIZADA)
// ---------------------------------------------------------------------------

// Apenas o administrador do SNT (SntMSP com atributo hf.Type == "admin") pode credenciar/descredenciar CETs.
export function conferirAdminSnt(mspId: string, hfType: string | null | undefined): void {
  if (mspId !== 'SntMSP' || hfType !== 'admin') {
    throw erro('CET_NAO_AUTORIZADA', 'apenas o administrador do SNT (SntMSP) pode gerenciar o credenciamento de CETs');
  }
}

// Valida os parâmetros do CredenciarCet (DADOS_INVALIDOS).
export function validarDadosCredenciamento(mspId: string, sigla: string): void {
  if (typeof mspId !== 'string' || !FORMATO_MSP.test(mspId)) {
    throw erro('DADOS_INVALIDOS', `mspId inválido: ${mspId}`);
  }
  if (mspId === 'SntMSP') {
    throw erro('DADOS_INVALIDOS', 'o SNT (SntMSP) não pode ser credenciado como CET');
  }
  if (typeof sigla !== 'string' || !FORMATO_CET.test(sigla)) {
    throw erro('DADOS_INVALIDOS', `sigla inválida: ${sigla} (esperado CET-UF)`);
  }
}

// Valida o mspId informado no DescredenciarCet (DADOS_INVALIDOS).
export function validarMspId(mspId: string): void {
  if (typeof mspId !== 'string' || !FORMATO_MSP.test(mspId)) {
    throw erro('DADOS_INVALIDOS', `mspId inválido: ${mspId}`);
  }
}

// Confere no cadastro lido do ledger se quem assinou é uma CET ativa e corresponde ao evento.
export function conferirCetDeQuemAssinou(
  evento: Evento,
  mspDeQuemAssinou: string,
  cadastroCet: CadastroCet | null
): void {
  if (!cadastroCet || !cadastroCet.ativa) {
    throw erro('CET_NAO_AUTORIZADA', `a organização ${mspDeQuemAssinou} não está credenciada como CET ativa`);
  }
  if (cadastroCet.sigla !== evento.cet) {
    throw erro('CET_NAO_AUTORIZADA', `quem assinou é da ${cadastroCet.sigla}, mas o evento é da ${evento.cet}`);
  }
}

// ---------------------------------------------------------------------------
// Regras 4 a 7: o evento combina com a situação atual do paciente? (TRANSICAO_INVALIDA)
// (a regra 3, de duplicata, depende do ledger e fica em movimentacao.ts)
// ---------------------------------------------------------------------------

export function conferirIntegridade(evento: Evento, estado: EstadoPaciente | null): void {
  // Paciente que ainda não existe: só pode começar com a INCLUSAO de sequência 1
  if (estado === null) {
    if (evento.tipo !== 'INCLUSAO') {
      throw erro('TRANSICAO_INVALIDA', `paciente ainda não incluído; ${evento.tipo} não é permitido`);
    }
    if (evento.sequencia !== 1) {
      throw erro('TRANSICAO_INVALIDA', `a INCLUSAO deve ter sequencia 1, veio ${evento.sequencia}`);
    }
    return;
  }

  // Regra 4: transições permitidas a partir do status atual
  const permitido =
    (evento.tipo === 'SUSPENSAO' && estado.status === 'ATIVO') ||
    (evento.tipo === 'REATIVACAO' && estado.status === 'SUSPENSO') ||
    (evento.tipo === 'REMOCAO' && (estado.status === 'ATIVO' || estado.status === 'SUSPENSO'));
  if (!permitido) {
    throw erro('TRANSICAO_INVALIDA', `evento de ${evento.tipo} não é permitido para paciente ${estado.status}`);
  }

  // Regra 5: só a CET que incluiu o paciente pode movimentá-lo
  if (evento.cet !== estado.cet) {
    throw erro('TRANSICAO_INVALIDA', `o paciente é da ${estado.cet}, que fez a inclusão`);
  }

  // Regra 6: a sequência tem que ser exatamente a próxima (nenhum evento perdido no meio)
  if (evento.sequencia !== estado.ultimaSequencia + 1) {
    throw erro('TRANSICAO_INVALIDA', `sequencia esperada ${estado.ultimaSequencia + 1}, veio ${evento.sequencia}`);
  }

  // Regra 7: a data não pode voltar no tempo
  // (as datas estão todas no mesmo formato, então dá para comparar como texto)
  if (evento.dataOcorrencia < estado.ultimaDataOcorrencia) {
    throw erro('TRANSICAO_INVALIDA', 'dataOcorrencia anterior à do último evento do paciente');
  }

  // Regra 8: consistência do órgão (v1.4)
  if (evento.orgao !== estado.orgao) {
    throw erro('DADOS_INVALIDOS', `o paciente pertence à lista de ${estado.orgao}; órgão não pode ser alterado`);
  }
}

// ---------------------------------------------------------------------------
// Status e resumo do paciente
// ---------------------------------------------------------------------------

// Status em que o paciente fica depois de cada tipo de evento (contrato, seção 1.3)
export function statusDepoisDe(tipo: TipoEvento): Status {
  if (tipo === 'SUSPENSAO') return 'SUSPENSO';
  if (tipo === 'REMOCAO') return 'REMOVIDO';
  return 'ATIVO'; // INCLUSAO e REATIVACAO
}

// Monta o novo resumo do paciente depois de um evento aceito.
// "agora" é a data da transação (vem do Fabric, igual em todos os peers), nunca o relógio do computador.
export function novoEstado(estado: EstadoPaciente | null, evento: Evento, agora: string): EstadoPaciente {
  return {
    docType: 'paciente',
    pseudonimo: evento.paciente,
    cet: estado === null ? evento.cet : estado.cet,
    orgao: estado === null ? evento.orgao : estado.orgao,
    status: statusDepoisDe(evento.tipo),
    motivoRemocao: evento.tipo === 'REMOCAO' ? evento.motivo : null,
    dataInclusao: estado === null ? evento.dataOcorrencia : estado.dataInclusao,
    ultimaSequencia: evento.sequencia,
    ultimaDataOcorrencia: evento.dataOcorrencia,
    ultimoEventoId: evento.idEventoOrigem,
    atualizadoEm: agora,
  };
}

// ---------------------------------------------------------------------------
// Consultas: data limite, lista na data e linha do tempo
// ---------------------------------------------------------------------------

// Quando não há limite, usamos uma data bem no futuro (assim a consulta é sempre igual)
export const SEM_LIMITE = '9999-12-31T23:59:59.999Z';

// Converte a data recebida na consulta para o limite usado nas comparações:
//   ""            -> sem limite
//   "2026-03-15"  -> "2026-03-15T23:59:59.999Z" (o dia inteiro)
//   data completa -> ela mesma
export function limiteDaConsulta(dataISO: string): string {
  if (dataISO === '') {
    return SEM_LIMITE;
  }
  if (FORMATO_DIA.test(dataISO)) {
    const limite = `${dataISO}T23:59:59.999Z`;
    if (dataValida(limite)) {
      return limite;
    }
  } else if (dataValida(dataISO)) {
    return dataISO;
  }
  throw erro('DADOS_INVALIDOS', 'data da consulta deve ser AAAA-MM-DD ou AAAA-MM-DDTHH:MM:SS.sssZ');
}

// Compara dois textos de forma fixa (sem depender do idioma do computador)
function compararTexto(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

// Tira o docType e devolve o evento com os campos que a API mostra
function semDocType(e: EventoGravado): Evento & { txId: string; gravadoEm: string } {
  return {
    idEventoOrigem: e.idEventoOrigem,
    paciente: e.paciente,
    tipo: e.tipo,
    cet: e.cet,
    orgao: e.orgao,
    dataOcorrencia: e.dataOcorrencia,
    sequencia: e.sequencia,
    motivo: e.motivo,
    txId: e.txId,
    gravadoEm: e.gravadoEm,
  };
}

// Monta a lista de espera como estava na data limite (contrato, seção 2).
// Recebe os eventos gravados (de todos os pacientes) e faz o "replay" de cada paciente.
export function montarLista(eventos: EventoGravado[], limite: string, orgaoFiltro?: string): PacienteEstado[] {
  // 1. Separa os eventos por paciente, só os que aconteceram até a data limite
  const porPaciente = new Map<string, EventoGravado[]>();
  for (const e of eventos) {
    if (e.dataOcorrencia <= limite) {
      const lista = porPaciente.get(e.paciente) || [];
      lista.push(e);
      porPaciente.set(e.paciente, lista);
    }
  }

  // 2. Para cada paciente, aplica os eventos na ordem da sequência e descobre como ele estava
  const linhas: (PacienteEstado & { idInclusao: string })[] = [];
  for (const [pseudonimo, lista] of porPaciente) {
    lista.sort((a, b) => a.sequencia - b.sequencia);
    const inclusao = lista[0]; // a regra 4 garante que o primeiro evento é a INCLUSAO
    const ultimo = lista[lista.length - 1];
    linhas.push({
      paciente: pseudonimo,
      cet: inclusao.cet,
      orgao: inclusao.orgao,
      status: statusDepoisDe(ultimo.tipo),
      posicao: null,
      motivoRemocao: ultimo.tipo === 'REMOCAO' ? ultimo.motivo : null,
      ultimoEvento: ultimo.idEventoOrigem,
      dataInclusao: inclusao.dataOcorrencia,
      idInclusao: inclusao.idEventoOrigem,
    });
  }

  // 3. Só os ATIVOS recebem posição (1, 2, 3...) DENTRO DO SEU RESPECTIVO ÓRGÃO (v1.4)
  const ativos = linhas.filter((l) => l.status === 'ATIVO');
  const ativosPorOrgao = new Map<string, typeof linhas>();
  for (const a of ativos) {
    const grupo = ativosPorOrgao.get(a.orgao) || [];
    grupo.push(a);
    ativosPorOrgao.set(a.orgao, grupo);
  }

  for (const [_, grupo] of ativosPorOrgao) {
    // Quem foi incluído antes fica na frente; empate, pelo idEventoOrigem da inclusão
    grupo.sort((a, b) => compararTexto(a.dataInclusao, b.dataInclusao) || compararTexto(a.idInclusao, b.idInclusao));
    grupo.forEach((l, i) => {
      l.posicao = i + 1;
    });
  }

  const suspensos = linhas.filter((l) => l.status === 'SUSPENSO');
  suspensos.sort((a, b) => compararTexto(a.dataInclusao, b.dataInclusao));

  const removidos = linhas.filter((l) => l.status === 'REMOVIDO');
  removidos.sort((a, b) => compararTexto(a.dataInclusao, b.dataInclusao));

  // 4. Junta na lista final: ativos primeiro (por órgão e posição), depois suspensos, depois removidos
  let resultado = [...ativos, ...suspensos, ...removidos].map((l) => ({
    paciente: l.paciente,
    cet: l.cet,
    orgao: l.orgao,
    status: l.status,
    posicao: l.posicao,
    motivoRemocao: l.motivoRemocao,
    ultimoEvento: l.ultimoEvento,
    dataInclusao: l.dataInclusao,
  }));

  if (orgaoFiltro && orgaoFiltro !== '') {
    resultado = resultado.filter((p) => p.orgao === orgaoFiltro);
  }

  return resultado;
}

// Monta a linha do tempo de um paciente até a data limite.
// A posição vem da lista da mesma data, para as duas consultas sempre concordarem.
// Devolve null se o paciente não tiver nenhum evento até a data (a API responde 404).
export function montarHistorico(
  eventosDoPaciente: EventoGravado[],
  lista: PacienteEstado[],
  limite: string
): HistoricoPaciente | null {
  const ateData = eventosDoPaciente
    .filter((e) => e.dataOcorrencia <= limite)
    .sort((a, b) => a.sequencia - b.sequencia);

  if (ateData.length === 0) {
    return null;
  }

  const ultimo = ateData[ateData.length - 1];
  const naLista = lista.find((p) => p.paciente === ultimo.paciente);

  return {
    paciente: ultimo.paciente,
    orgao: ateData[0].orgao,
    statusNaData: statusDepoisDe(ultimo.tipo),
    posicaoNaData: naLista ? naLista.posicao : null,
    motivoRemocao: ultimo.tipo === 'REMOCAO' ? ultimo.motivo : null,
    dataInclusao: ateData[0].dataOcorrencia,
    eventos: ateData.map(semDocType),
  };
}
