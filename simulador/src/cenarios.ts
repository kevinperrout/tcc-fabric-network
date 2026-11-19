import { calcularPseudonimo } from './pseudonimo';

export type TipoEvento =
  | 'INCLUSAO'
  | 'SUSPENSAO'
  | 'REATIVACAO'
  | 'REMOCAO';

export type CetOrigem = 'CET-RJ' | 'CET-SP';

export type TipoOrgao =
  | 'RIM'
  | 'FIGADO'
  | 'CORACAO'
  | 'PULMAO'
  | 'PANCREAS'
  | 'CORNEA';

export interface EventoSimulado {
  idEventoOrigem: string;
  paciente: string;
  tipo: TipoEvento;
  cet: CetOrigem;
  orgao: TipoOrgao;
  dataOcorrencia: string;
  sequencia: number;
  motivo?: 'transplante' | 'obito' | null;
}

// Auxiliar para somar dias a uma data base e formatar em ISO 8601 UTC terminando em .000Z
function formatarDataUTC(ano: number, mes: number, dia: number, hora = 10, minuto = 0): string {
  const d = new Date(Date.UTC(ano, mes - 1, dia, hora, minuto, 0, 0));
  return d.toISOString();
}

function adicionarDias(dataISO: string, dias: number, horasExtras = 0): string {
  const d = new Date(dataISO);
  d.setUTCDate(d.getUTCDate() + dias);
  d.setUTCHours(d.getUTCHours() + horasExtras);
  return d.toISOString();
}

const ORGAOS_SIMULACAO: TipoOrgao[] = [
  'RIM',
  'FIGADO',
  'CORACAO',
  'PULMAO',
  'PANCREAS',
  'CORNEA',
];

// Gera exatamente 100 eventos coerentes cobrindo os 4 cenarios da secao 4.4 do TCC (v1.4)
// Modelo v1.4: Posicoes calculadas deterministicamente por orgao; eventos registram fatos brutos.
export function gerar100EventosCoerentes(segredo: string): EventoSimulado[] {
  const todosEventos: EventoSimulado[] = [];

  // =========================================================================
  // CENÁRIO 1: Inclusão simples (12 pacientes -> 12 eventos)
  // Pacientes incluídos na fila que permanecem aguardando ativamente por tempo de espera.
  // Distribuídos em pares para que cada órgão tenha pacientes na CET-RJ e na CET-SP.
  // =========================================================================
  for (let i = 1; i <= 12; i++) {
    const cet: CetOrigem = i % 2 === 1 ? 'CET-RJ' : 'CET-SP';
    const orgao: TipoOrgao = ORGAOS_SIMULACAO[Math.floor((i - 1) / 2) % ORGAOS_SIMULACAO.length];
    const pseudonimo = calcularPseudonimo(`PACIENTE-SIM-C1-${i}`, segredo);
    const dataInclusao = formatarDataUTC(2026, 8, 10 + i, 9, 30);

    todosEventos.push({
      idEventoOrigem: '', // sera atribuido apos ordenacao cronologica
      paciente: pseudonimo,
      tipo: 'INCLUSAO',
      cet,
      orgao,
      dataOcorrencia: dataInclusao,
      sequencia: 1,
    });
  }

  // =========================================================================
  // CENÁRIO 2: Suspensão e Reativação Clínica (8 pacientes -> 24 eventos)
  // Paciente entra -> e suspenso por quadro clinico temporario -> recupera-se e e reativado
  // =========================================================================
  for (let i = 1; i <= 8; i++) {
    const cet: CetOrigem = i % 2 === 1 ? 'CET-RJ' : 'CET-SP';
    const orgao: TipoOrgao = ORGAOS_SIMULACAO[Math.floor((i - 1) / 2) % ORGAOS_SIMULACAO.length];
    const pseudonimo = calcularPseudonimo(`PACIENTE-SIM-C2-${i}`, segredo);
    const dataInclusao = formatarDataUTC(2026, 8, 2 + i, 8, 0);
    const dataSuspensao = adicionarDias(dataInclusao, 15 + i * 2, 4);
    const dataReativacao = adicionarDias(dataSuspensao, 12 + i * 2, 2);

    todosEventos.push(
      {
        idEventoOrigem: '',
        paciente: pseudonimo,
        tipo: 'INCLUSAO',
        cet,
        orgao,
        dataOcorrencia: dataInclusao,
        sequencia: 1,
      },
      {
        idEventoOrigem: '',
        paciente: pseudonimo,
        tipo: 'SUSPENSAO',
        cet,
        orgao,
        dataOcorrencia: dataSuspensao,
        sequencia: 2,
      },
      {
        idEventoOrigem: '',
        paciente: pseudonimo,
        tipo: 'REATIVACAO',
        cet,
        orgao,
        dataOcorrencia: dataReativacao,
        sequencia: 3,
      }
    );
  }

  // =========================================================================
  // CENÁRIO 3: Múltiplas Movimentações e Acompanhamento Prolongado (8 pacientes -> 36 eventos)
  // 4 pacientes C3A (5 eventos: Inc + Susp + Reat + Susp + Reat) = 20 eventos
  // 4 pacientes C3B (4 eventos: Inc + Susp + Reat + Susp) = 16 eventos
  // =========================================================================
  for (let i = 1; i <= 4; i++) {
    const cet: CetOrigem = i % 2 === 1 ? 'CET-RJ' : 'CET-SP';
    const orgao: TipoOrgao = ORGAOS_SIMULACAO[Math.floor((i - 1) / 2)];
    const pseudonimo = calcularPseudonimo(`PACIENTE-SIM-C3A-${i}`, segredo);
    const d1 = formatarDataUTC(2026, 9, 1 + i, 11, 0);
    const d2 = adicionarDias(d1, 8);
    const d3 = adicionarDias(d2, 10);
    const d4 = adicionarDias(d3, 12);
    const d5 = adicionarDias(d4, 14);

    todosEventos.push(
      { idEventoOrigem: '', paciente: pseudonimo, tipo: 'INCLUSAO', cet, orgao, dataOcorrencia: d1, sequencia: 1 },
      { idEventoOrigem: '', paciente: pseudonimo, tipo: 'SUSPENSAO', cet, orgao, dataOcorrencia: d2, sequencia: 2 },
      { idEventoOrigem: '', paciente: pseudonimo, tipo: 'REATIVACAO', cet, orgao, dataOcorrencia: d3, sequencia: 3 },
      { idEventoOrigem: '', paciente: pseudonimo, tipo: 'SUSPENSAO', cet, orgao, dataOcorrencia: d4, sequencia: 4 },
      { idEventoOrigem: '', paciente: pseudonimo, tipo: 'REATIVACAO', cet, orgao, dataOcorrencia: d5, sequencia: 5 }
    );
  }

  for (let i = 1; i <= 4; i++) {
    const cet: CetOrigem = i % 2 === 1 ? 'CET-RJ' : 'CET-SP';
    const orgao: TipoOrgao = ORGAOS_SIMULACAO[2 + Math.floor((i - 1) / 2)];
    const pseudonimo = calcularPseudonimo(`PACIENTE-SIM-C3B-${i}`, segredo);
    const d1 = formatarDataUTC(2026, 9, 6 + i, 14, 0);
    const d2 = adicionarDias(d1, 7);
    const d3 = adicionarDias(d2, 9);
    const d4 = adicionarDias(d3, 11);

    todosEventos.push(
      { idEventoOrigem: '', paciente: pseudonimo, tipo: 'INCLUSAO', cet, orgao, dataOcorrencia: d1, sequencia: 1 },
      { idEventoOrigem: '', paciente: pseudonimo, tipo: 'SUSPENSAO', cet, orgao, dataOcorrencia: d2, sequencia: 2 },
      { idEventoOrigem: '', paciente: pseudonimo, tipo: 'REATIVACAO', cet, orgao, dataOcorrencia: d3, sequencia: 3 },
      { idEventoOrigem: '', paciente: pseudonimo, tipo: 'SUSPENSAO', cet, orgao, dataOcorrencia: d4, sequencia: 4 }
    );
  }

  // =========================================================================
  // CENÁRIO 4: Remoções por Transplante ou Óbito (8 pacientes -> 28 eventos)
  // 4 pacientes C4A (3 eventos: Inc + Susp + Remocao) = 12 eventos (2 transplantes, 2 obitos)
  // 4 pacientes C4B (4 eventos: Inc + Susp + Reat + Remocao) = 16 eventos (2 transplantes, 2 obitos)
  // =========================================================================
  for (let i = 1; i <= 4; i++) {
    const cet: CetOrigem = i % 2 === 1 ? 'CET-RJ' : 'CET-SP';
    const orgao: TipoOrgao = ORGAOS_SIMULACAO[Math.floor((i - 1) / 2)];
    const pseudonimo = calcularPseudonimo(`PACIENTE-SIM-C4A-${i}`, segredo);
    const d1 = formatarDataUTC(2026, 10, 1 + i, 9, 0);
    const d2 = adicionarDias(d1, 7);
    const d3 = adicionarDias(d2, 8);
    const motivo = i % 2 === 1 ? 'transplante' : 'obito';

    todosEventos.push(
      { idEventoOrigem: '', paciente: pseudonimo, tipo: 'INCLUSAO', cet, orgao, dataOcorrencia: d1, sequencia: 1 },
      { idEventoOrigem: '', paciente: pseudonimo, tipo: 'SUSPENSAO', cet, orgao, dataOcorrencia: d2, sequencia: 2 },
      { idEventoOrigem: '', paciente: pseudonimo, tipo: 'REMOCAO', cet, orgao, dataOcorrencia: d3, sequencia: 3, motivo }
    );
  }

  for (let i = 1; i <= 4; i++) {
    const cet: CetOrigem = i % 2 === 1 ? 'CET-RJ' : 'CET-SP';
    const orgao: TipoOrgao = ORGAOS_SIMULACAO[2 + Math.floor((i - 1) / 2)];
    const pseudonimo = calcularPseudonimo(`PACIENTE-SIM-C4B-${i}`, segredo);
    const d1 = formatarDataUTC(2026, 10, 5 + i, 10, 0);
    const d2 = adicionarDias(d1, 10);
    const d3 = adicionarDias(d2, 12);
    const d4 = adicionarDias(d3, 14);
    const motivo = i % 2 === 1 ? 'transplante' : 'obito';

    todosEventos.push(
      { idEventoOrigem: '', paciente: pseudonimo, tipo: 'INCLUSAO', cet, orgao, dataOcorrencia: d1, sequencia: 1 },
      { idEventoOrigem: '', paciente: pseudonimo, tipo: 'SUSPENSAO', cet, orgao, dataOcorrencia: d2, sequencia: 2 },
      { idEventoOrigem: '', paciente: pseudonimo, tipo: 'REATIVACAO', cet, orgao, dataOcorrencia: d3, sequencia: 3 },
      { idEventoOrigem: '', paciente: pseudonimo, tipo: 'REMOCAO', cet, orgao, dataOcorrencia: d4, sequencia: 4, motivo }
    );
  }

  // =========================================================================
  // Ordena todos os eventos cronologicamente por dataOcorrencia
  // Isso simula o fluxo natural de eventos chegando a API dia apos dia!
  // =========================================================================
  todosEventos.sort((a, b) => a.dataOcorrencia.localeCompare(b.dataOcorrencia));

  // Atribui o idEventoOrigem unico sequencial baseado na ordem cronologica
  todosEventos.forEach((evento, index) => {
    const numeroFormatado = String(index + 1).padStart(4, '0');
    evento.idEventoOrigem = `SNT-EVT-${numeroFormatado}`;
  });

  return todosEventos;
}
