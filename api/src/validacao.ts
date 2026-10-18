// Tipos fundamentais combinados no docs/contrato.md v1.2
export type TipoEvento =
  | 'INCLUSAO'
  | 'SUSPENSAO'
  | 'REATIVACAO'
  | 'REMOCAO';

export type CetOrigem = 'CET-RJ' | 'CET-SP';

export interface Evento {
  idEventoOrigem: string;
  paciente: string;
  tipo: TipoEvento;
  cet: CetOrigem;
  dataOcorrencia: string;
  sequencia: number;
  motivo?: 'transplante' | 'obito' | null;
}

// Chaves autorizadas no payload do evento (LGPD e integridade do contrato)
const CAMPOS_PERMITIDOS_CONTRATO = new Set([
  'idEventoOrigem',
  'paciente',
  'tipo',
  'cet',
  'dataOcorrencia',
  'sequencia',
  'motivo',
]);

// Normaliza e valida a data ISO 8601 UTC sem permitir datas inexistentes (ex: 2026-02-30)
export function validarDataIsoUtc(dataStr: any): { valida: boolean; normalizada?: string; motivo?: string } {
  if (typeof dataStr !== 'string') {
    return { valida: false, motivo: 'data deve ser texto' };
  }

  // Aceita com ou sem milissegundos terminando estritamente em 'Z'
  const regexIso = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/;
  if (!regexIso.test(dataStr)) {
    return {
      valida: false,
      motivo: 'formato deve ser ISO 8601 UTC estrito (ex: 2026-03-15T13:42:00.000Z)',
    };
  }

  // Normaliza para ter sempre 3 digitos de milissegundos (.sssZ)
  const dataNormalizada = dataStr.includes('.')
    ? dataStr
    : dataStr.replace('Z', '.000Z');

  const d = new Date(dataNormalizada);
  if (isNaN(d.getTime())) {
    return { valida: false, motivo: 'data invalida' };
  }

  // Verifica se a reconstrucao da data gera exatamente a mesma string
  // Isso impede que datas impossiveis como 2026-02-30 virem 2026-03-02
  if (d.toISOString() !== dataNormalizada) {
    return {
      valida: false,
      motivo: `data/hora inexistente no calendario (ex: dia invalido para o mes)`,
    };
  }

  return { valida: true, normalizada: dataNormalizada };
}

// Valida formato de data para queries como /lista?data=AAAA-MM-DD
export function validarDataConsulta(dataStr: any): { valida: boolean; normalizada?: string } {
  if (typeof dataStr !== 'string') return { valida: false };

  // Formato AAAA-MM-DD
  const regexDia = /^\d{4}-\d{2}-\d{2}$/;
  if (regexDia.test(dataStr)) {
    const d = new Date(`${dataStr}T00:00:00.000Z`);
    if (isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== dataStr) {
      return { valida: false };
    }
    return { valida: true, normalizada: dataStr };
  }

  // Tambem aceita ISO completo
  const resIso = validarDataIsoUtc(dataStr);
  if (resIso.valida && resIso.normalizada) {
    return { valida: true, normalizada: resIso.normalizada };
  }

  return { valida: false };
}

// Confere se o objeto recebido segue rigorosamente as regras do contrato v1.2.
// Devolve uma lista de problemas encontrados; se vazia, o evento e valido.
export function validarEvento(evento: any): string[] {
  const problemas: string[] = [];
  const tiposValidos: TipoEvento[] = [
    'INCLUSAO',
    'SUSPENSAO',
    'REATIVACAO',
    'REMOCAO',
  ];

  if (!evento || typeof evento !== 'object' || Array.isArray(evento)) {
    return ['O corpo da requisicao deve ser um objeto JSON valido'];
  }

  // 1. Whitelist estrita de campos (rejeita campos extras como nomeReal, cpf ou posicao legada)
  const chavesEnviadas = Object.keys(evento);
  for (const chave of chavesEnviadas) {
    if (!CAMPOS_PERMITIDOS_CONTRATO.has(chave)) {
      problemas.push(`campo desconhecido ou proibido pelo contrato: '${chave}'`);
    }
  }

  // 2. Identificador de origem no SNT (unico)
  if (!evento.idEventoOrigem || typeof evento.idEventoOrigem !== 'string' || evento.idEventoOrigem.trim() === '') {
    problemas.push('idEventoOrigem e obrigatorio e deve ser texto nao vazio');
  }

  // 3. Pseudonimo do paciente
  if (!evento.paciente || typeof evento.paciente !== 'string' || evento.paciente.trim() === '') {
    problemas.push('paciente (pseudonimo) e obrigatorio e deve ser texto nao vazio');
  }

  // 4. Tipo da movimentacao
  if (!tiposValidos.includes(evento.tipo)) {
    problemas.push(
      `tipo invalido: ${evento.tipo}. Esperado: ${tiposValidos.join(', ')}`
    );
  }

  // 5. Central Estadual de Transplantes (CET)
  if (evento.cet !== 'CET-RJ' && evento.cet !== 'CET-SP') {
    problemas.push(`cet invalida: ${evento.cet}. Esperado: CET-RJ ou CET-SP`);
  }

  // 6. Data da ocorrencia em ISO 8601 UTC com checagem estrita sem rollover
  const checagemData = validarDataIsoUtc(evento.dataOcorrencia);
  if (!checagemData.valida) {
    problemas.push(`dataOcorrencia invalida: ${checagemData.motivo}`);
  }

  // 7. Sequencia numerica daquele paciente
  if (
    typeof evento.sequencia !== 'number' ||
    !Number.isInteger(evento.sequencia) ||
    evento.sequencia < 1
  ) {
    problemas.push('sequencia e obrigatoria e deve ser um numero inteiro positivo');
  }

  // 8. Regras condicionais para REMOCAO
  if (evento.tipo === 'REMOCAO') {
    if (evento.motivo !== 'transplante' && evento.motivo !== 'obito') {
      problemas.push(
        'motivo e obrigatorio para REMOCAO e deve ser "transplante" ou "obito"'
      );
    }
  } else if (evento.motivo !== undefined && evento.motivo !== null) {
    problemas.push('motivo so deve ser informado quando tipo for REMOCAO');
  }

  return problemas;
}
