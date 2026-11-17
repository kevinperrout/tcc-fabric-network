// Tipos fundamentais combinados no docs/contrato.md v1.5
export type TipoEvento =
  | 'INCLUSAO'
  | 'SUSPENSAO'
  | 'REATIVACAO'
  | 'REMOCAO';

export type CetOrigem = string;
export const FORMATO_CET = /^CET-[A-Z]{2}$/;

export function cetValida(cet: any): cet is string {
  return typeof cet === 'string' && FORMATO_CET.test(cet);
}

export type TipoOrgao =
  | 'RIM'
  | 'FIGADO'
  | 'CORACAO'
  | 'PULMAO'
  | 'PANCREAS'
  | 'CORNEA';

export const ORGAOS_VALIDOS: TipoOrgao[] = [
  'RIM',
  'FIGADO',
  'CORACAO',
  'PULMAO',
  'PANCREAS',
  'CORNEA',
];

export function orgaoValido(orgao: any): orgao is TipoOrgao {
  return typeof orgao === 'string' && ORGAOS_VALIDOS.includes(orgao as TipoOrgao);
}

export interface Evento {
  idEventoOrigem: string;
  paciente: string;
  tipo: TipoEvento;
  cet: CetOrigem;
  orgao: TipoOrgao;
  dataOcorrencia: string;
  sequencia: number;
  motivo?: 'transplante' | 'obito' | null;
}

// Formatos aceitos (contrato v1.4).
// O pseudonimo e o HMAC-SHA256 em hexadecimal: sempre 64 caracteres de 0-9 e a-f.
// Conferir o formato impede que um nome ou CPF entre no ledger dentro do proprio campo paciente.
export const FORMATO_PSEUDONIMO = /^[0-9a-f]{64}$/;
// O idEventoOrigem aceita so letras, numeros e hifen (ex: SNT-EVT-0001), ate 64 caracteres.
export const FORMATO_ID_EVENTO = /^[A-Za-z0-9-]{1,64}$/;

// Diz se um texto tem o formato de pseudonimo (usado tambem nas rotas de consulta)
export function pseudonimoValido(valor: any): boolean {
  return typeof valor === 'string' && FORMATO_PSEUDONIMO.test(valor);
}

// Chaves autorizadas no payload do evento (LGPD e integridade do contrato)
const CAMPOS_PERMITIDOS_CONTRATO = new Set([
  'idEventoOrigem',
  'paciente',
  'tipo',
  'cet',
  'orgao',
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

// Confere se o objeto recebido segue rigorosamente as regras do contrato v1.3.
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

  // 2. Identificador de origem no SNT (unico): letras, numeros e hifen, ate 64 caracteres
  if (typeof evento.idEventoOrigem !== 'string' || !FORMATO_ID_EVENTO.test(evento.idEventoOrigem)) {
    problemas.push('idEventoOrigem e obrigatorio e deve ter so letras, numeros e hifen (ate 64 caracteres)');
  }

  // 3. Pseudonimo do paciente: 64 caracteres hexadecimais minusculos (HMAC-SHA256)
  if (!pseudonimoValido(evento.paciente)) {
    problemas.push('paciente (pseudonimo) e obrigatorio e deve ter 64 caracteres hexadecimais minusculos');
  }

  // 4. Tipo da movimentacao
  if (!tiposValidos.includes(evento.tipo)) {
    problemas.push(
      `tipo invalido: ${evento.tipo}. Esperado: ${tiposValidos.join(', ')}`
    );
  }

  // 5. Central Estadual de Transplantes (CET)
  if (!cetValida(evento.cet)) {
    problemas.push(`cet invalida: ${evento.cet}. Esperado formato CET-UF (ex: CET-RJ, CET-SP)`);
  }

  // 6. Órgão ou tecido da movimentação (contrato v1.4)
  if (!orgaoValido(evento.orgao)) {
    problemas.push(
      `orgao invalido: ${evento.orgao}. Esperado: ${ORGAOS_VALIDOS.join(', ')}`
    );
  }

  // 7. Data da ocorrencia em ISO 8601 UTC com checagem estrita sem rollover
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
