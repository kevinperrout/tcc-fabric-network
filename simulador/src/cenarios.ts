import { calcularPseudonimo } from './pseudonimo';

export type TipoEvento =
  | 'INCLUSAO'
  | 'SUSPENSAO'
  | 'REATIVACAO'
  | 'MUDANCA_POSICAO'
  | 'REMOCAO';

export type CetOrigem = 'CET-RJ' | 'CET-SP';

export interface EventoSimulado {
  idEventoOrigem: string;
  paciente: string;
  tipo: TipoEvento;
  cet: CetOrigem;
  dataOcorrencia: string;
  sequencia: number;
  posicao?: number | null;
  motivo?: 'transplante' | 'obito' | null;
}

// Auxiliar para somar dias a uma data base e formatar em ISO 8601 UTC terminando em Z
function formatarDataUTC(ano: number, mes: number, dia: number, hora = 10, minuto = 0): string {
  const d = new Date(Date.UTC(ano, mes - 1, dia, hora, minuto, 0));
  return d.toISOString();
}

function adicionarDias(dataISO: string, dias: number, horasExtras = 0): string {
  const d = new Date(dataISO);
  d.setUTCDate(d.getUTCDate() + dias);
  d.setUTCHours(d.getUTCHours() + horasExtras);
  return d.toISOString();
}

// Gera exatamente 100 eventos coerentes cobrindo os 4 cenarios da secao 4.4 do TCC 1
export function gerar100EventosCoerentes(segredo: string): EventoSimulado[] {
  const todosEventos: EventoSimulado[] = [];

  // =========================================================================
  // CENÁRIO 1: Inclusão simples (8 pacientes -> 8 eventos)
  // Pacientes incluídos na fila que permanecem aguardando nas posições 15 a 22.
  // =========================================================================
  for (let i = 1; i <= 8; i++) {
    const cet: CetOrigem = i % 2 === 0 ? 'CET-RJ' : 'CET-SP';
    const pseudonimo = calcularPseudonimo(`PACIENTE-SIM-C1-${i}`, segredo);
    const dataInclusao = formatarDataUTC(2026, 1, 10 + i, 9, 30);

    todosEventos.push({
      idEventoOrigem: '', // sera atribuido apos ordenacao cronologica
      paciente: pseudonimo,
      tipo: 'INCLUSAO',
      cet,
      dataOcorrencia: dataInclusao,
      sequencia: 1,
      posicao: 14 + i, // posicoes 15 a 22 (ativas sem empates)
    });
  }

  // =========================================================================
  // CENÁRIO 2: Suspensão e Reativação (6 pacientes -> 18 eventos)
  // Paciente entra nas posicoes 9 a 14 -> e suspenso por quadro clinico temporario -> reativado
  // =========================================================================
  for (let i = 1; i <= 6; i++) {
    const cet: CetOrigem = i % 2 === 0 ? 'CET-RJ' : 'CET-SP';
    const pseudonimo = calcularPseudonimo(`PACIENTE-SIM-C2-${i}`, segredo);
    const dataInclusao = formatarDataUTC(2026, 1, 5 + i, 8, 0);
    const dataSuspensao = adicionarDias(dataInclusao, 20 + i * 2, 4);
    const dataReativacao = adicionarDias(dataSuspensao, 15 + i * 3, 2);

    todosEventos.push(
      {
        idEventoOrigem: '',
        paciente: pseudonimo,
        tipo: 'INCLUSAO',
        cet,
        dataOcorrencia: dataInclusao,
        sequencia: 1,
        posicao: 8 + i, // posicoes 9 a 14
      },
      {
        idEventoOrigem: '',
        paciente: pseudonimo,
        tipo: 'SUSPENSAO',
        cet,
        dataOcorrencia: dataSuspensao,
        sequencia: 2,
      },
      {
        idEventoOrigem: '',
        paciente: pseudonimo,
        tipo: 'REATIVACAO',
        cet,
        dataOcorrencia: dataReativacao,
        sequencia: 3,
      }
    );
  }

  // =========================================================================
  // CENÁRIO 3: Mudanças de Posição (8 pacientes -> 36 eventos)
  // 4 pacientes C3A (3 mudancas, terminando em 5, 6, 7, 8) = 16 eventos
  // 4 pacientes C3B (4 mudancas, terminando no topo: 1, 2, 3, 4) = 20 eventos
  // =========================================================================
  for (let i = 1; i <= 4; i++) {
    const cet: CetOrigem = i % 2 === 0 ? 'CET-RJ' : 'CET-SP';
    const pseudonimo = calcularPseudonimo(`PACIENTE-SIM-C3A-${i}`, segredo);
    const d1 = formatarDataUTC(2026, 2, 1 + i, 11, 0);
    const d2 = adicionarDias(d1, 10);
    const d3 = adicionarDias(d2, 12);
    const d4 = adicionarDias(d3, 14);

    todosEventos.push(
      { idEventoOrigem: '', paciente: pseudonimo, tipo: 'INCLUSAO', cet, dataOcorrencia: d1, sequencia: 1, posicao: 13 + i },
      { idEventoOrigem: '', paciente: pseudonimo, tipo: 'MUDANCA_POSICAO', cet, dataOcorrencia: d2, sequencia: 2, posicao: 10 + i },
      { idEventoOrigem: '', paciente: pseudonimo, tipo: 'MUDANCA_POSICAO', cet, dataOcorrencia: d3, sequencia: 3, posicao: 7 + i },
      { idEventoOrigem: '', paciente: pseudonimo, tipo: 'MUDANCA_POSICAO', cet, dataOcorrencia: d4, sequencia: 4, posicao: 4 + i } // 5, 6, 7, 8
    );
  }

  for (let i = 1; i <= 4; i++) {
    const cet: CetOrigem = i % 2 === 0 ? 'CET-RJ' : 'CET-SP';
    const pseudonimo = calcularPseudonimo(`PACIENTE-SIM-C3B-${i}`, segredo);
    const d1 = formatarDataUTC(2026, 2, 10 + i, 14, 0);
    const d2 = adicionarDias(d1, 8);
    const d3 = adicionarDias(d2, 10);
    const d4 = adicionarDias(d3, 11);
    const d5 = adicionarDias(d4, 15);

    todosEventos.push(
      { idEventoOrigem: '', paciente: pseudonimo, tipo: 'INCLUSAO', cet, dataOcorrencia: d1, sequencia: 1, posicao: 8 + i },
      { idEventoOrigem: '', paciente: pseudonimo, tipo: 'MUDANCA_POSICAO', cet, dataOcorrencia: d2, sequencia: 2, posicao: 6 + i },
      { idEventoOrigem: '', paciente: pseudonimo, tipo: 'MUDANCA_POSICAO', cet, dataOcorrencia: d3, sequencia: 3, posicao: 4 + i },
      { idEventoOrigem: '', paciente: pseudonimo, tipo: 'MUDANCA_POSICAO', cet, dataOcorrencia: d4, sequencia: 4, posicao: 2 + i },
      { idEventoOrigem: '', paciente: pseudonimo, tipo: 'MUDANCA_POSICAO', cet, dataOcorrencia: d5, sequencia: 5, posicao: i } // 1, 2, 3, 4
    );
  }

  // =========================================================================
  // CENÁRIO 4: Remoções por Transplante ou Óbito (8 pacientes -> 38 eventos)
  // 2 pacientes com 4 eventos (Inclusao + Mudanca + Mudanca + Remocao) = 8
  // 6 pacientes com 5 eventos (Inclusao + Mudanca + Suspensao + Reativacao + Remocao) = 30
  // Total cenario 4 = 38 eventos
  // =========================================================================
  for (let i = 1; i <= 2; i++) {
    const cet: CetOrigem = i % 2 === 0 ? 'CET-RJ' : 'CET-SP';
    const pseudonimo = calcularPseudonimo(`PACIENTE-SIM-C4A-${i}`, segredo);
    const d1 = formatarDataUTC(2026, 3, 1 + i, 9, 0);
    const d2 = adicionarDias(d1, 7);
    const d3 = adicionarDias(d2, 8);
    const d4 = adicionarDias(d3, 10);
    const motivo = i === 1 ? 'transplante' : 'obito';

    todosEventos.push(
      { idEventoOrigem: '', paciente: pseudonimo, tipo: 'INCLUSAO', cet, dataOcorrencia: d1, sequencia: 1, posicao: 2 + i },
      { idEventoOrigem: '', paciente: pseudonimo, tipo: 'MUDANCA_POSICAO', cet, dataOcorrencia: d2, sequencia: 2, posicao: 1 + i },
      { idEventoOrigem: '', paciente: pseudonimo, tipo: 'MUDANCA_POSICAO', cet, dataOcorrencia: d3, sequencia: 3, posicao: i },
      { idEventoOrigem: '', paciente: pseudonimo, tipo: 'REMOCAO', cet, dataOcorrencia: d4, sequencia: 4, motivo }
    );
  }

  for (let i = 1; i <= 6; i++) {
    const cet: CetOrigem = i % 2 === 0 ? 'CET-RJ' : 'CET-SP';
    const pseudonimo = calcularPseudonimo(`PACIENTE-SIM-C4B-${i}`, segredo);
    const d1 = formatarDataUTC(2026, 3, 5 + i, 10, 0);
    const d2 = adicionarDias(d1, 10);
    const d3 = adicionarDias(d2, 12);
    const d4 = adicionarDias(d3, 14);
    const d5 = adicionarDias(d4, 18);
    const motivo = i % 2 === 1 ? 'transplante' : 'obito';

    todosEventos.push(
      { idEventoOrigem: '', paciente: pseudonimo, tipo: 'INCLUSAO', cet, dataOcorrencia: d1, sequencia: 1, posicao: 5 + i },
      { idEventoOrigem: '', paciente: pseudonimo, tipo: 'MUDANCA_POSICAO', cet, dataOcorrencia: d2, sequencia: 2, posicao: 2 + i },
      { idEventoOrigem: '', paciente: pseudonimo, tipo: 'SUSPENSAO', cet, dataOcorrencia: d3, sequencia: 3 },
      { idEventoOrigem: '', paciente: pseudonimo, tipo: 'REATIVACAO', cet, dataOcorrencia: d4, sequencia: 4 },
      { idEventoOrigem: '', paciente: pseudonimo, tipo: 'REMOCAO', cet, dataOcorrencia: d5, sequencia: 5, motivo }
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
