// Tipos fundamentais combinados no docs/contrato.md
export type TipoEvento =
  | 'INCLUSAO'
  | 'SUSPENSAO'
  | 'REATIVACAO'
  | 'MUDANCA_POSICAO'
  | 'REMOCAO';

export type CetOrigem = 'CET-RJ' | 'CET-SP';

export interface Evento {
  idEventoOrigem: string;
  paciente: string;
  tipo: TipoEvento;
  cet: CetOrigem;
  dataOcorrencia: string;
  sequencia: number;
  posicao?: number | null;
  motivo?: 'transplante' | 'obito' | null;
}

// Confere se o objeto recebido segue rigorosamente as regras do contrato.
// Devolve uma lista de problemas encontrados; se vazia, o evento e valido.
export function validarEvento(evento: any): string[] {
  const problemas: string[] = [];
  const tiposValidos: TipoEvento[] = [
    'INCLUSAO',
    'SUSPENSAO',
    'REATIVACAO',
    'MUDANCA_POSICAO',
    'REMOCAO',
  ];

  if (!evento || typeof evento !== 'object') {
    return ['O corpo da requisicao deve ser um objeto JSON valido'];
  }

  // 1. Identificador de origem no SNT (unico)
  if (!evento.idEventoOrigem || typeof evento.idEventoOrigem !== 'string') {
    problemas.push('idEventoOrigem e obrigatorio e deve ser texto');
  }

  // 2. Pseudonimo do paciente
  if (!evento.paciente || typeof evento.paciente !== 'string') {
    problemas.push('paciente (pseudonimo) e obrigatorio e deve ser texto');
  }

  // 3. Tipo da movimentacao
  if (!tiposValidos.includes(evento.tipo)) {
    problemas.push(
      `tipo invalido: ${evento.tipo}. Esperado: ${tiposValidos.join(', ')}`
    );
  }

  // 4. Central Estadual de Transplantes (CET)
  if (evento.cet !== 'CET-RJ' && evento.cet !== 'CET-SP') {
    problemas.push(`cet invalida: ${evento.cet}. Esperado: CET-RJ ou CET-SP`);
  }

  // 5. Data da ocorrencia em ISO 8601 UTC terminando com 'Z'
  if (
    typeof evento.dataOcorrencia !== 'string' ||
    !evento.dataOcorrencia.endsWith('Z') ||
    isNaN(Date.parse(evento.dataOcorrencia))
  ) {
    problemas.push(
      'dataOcorrencia deve estar no formato ISO 8601 em UTC terminando com Z (ex: 2026-03-15T13:42:00.000Z)'
    );
  }

  // 6. Sequencia numerica daquele paciente
  if (
    typeof evento.sequencia !== 'number' ||
    !Number.isInteger(evento.sequencia) ||
    evento.sequencia < 1
  ) {
    problemas.push('sequencia e obrigatoria e deve ser um numero inteiro positivo');
  }

  // 7. Regras condicionais do contrato
  if (evento.tipo === 'MUDANCA_POSICAO') {
    if (
      typeof evento.posicao !== 'number' ||
      !Number.isInteger(evento.posicao) ||
      evento.posicao < 1
    ) {
      problemas.push(
        'posicao e obrigatoria e deve ser um inteiro positivo para o tipo MUDANCA_POSICAO'
      );
    }
  }

  if (evento.tipo === 'REMOCAO') {
    if (evento.motivo !== 'transplante' && evento.motivo !== 'obito') {
      problemas.push(
        'motivo e obrigatorio para REMOCAO e deve ser "transplante" ou "obito"'
      );
    }
  }

  return problemas;
}
