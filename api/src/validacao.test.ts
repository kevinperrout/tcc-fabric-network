import test from 'node:test';
import assert from 'node:assert/strict';
import { validarEvento, validarDataIsoUtc, validarDataConsulta, pseudonimoValido, Evento } from './validacao';
import { FabricFalso } from './fabricFalso';

// Pseudonimos de teste no formato do contrato v1.3 (64 caracteres hexadecimais)
const PAC_A = 'a'.repeat(64);
const PAC_B = 'b'.repeat(64);
const PAC_C = 'c'.repeat(64);

test('validarEvento deve aceitar um evento correto do contrato v1.3', () => {
  const eventoValido = {
    idEventoOrigem: 'SNT-0001',
    paciente: PAC_A,
    tipo: 'INCLUSAO',
    cet: 'CET-RJ',
    dataOcorrencia: '2026-03-15T10:00:00.000Z',
    sequencia: 1,
  };

  const problemas = validarEvento(eventoValido);
  assert.equal(problemas.length, 0);
});

test('validarEvento deve recusar campos fora do contrato (ex: nomeReal, posicao)', () => {
  const eventoComCampoExtra = {
    idEventoOrigem: 'SNT-0002',
    paciente: PAC_A,
    tipo: 'INCLUSAO',
    cet: 'CET-RJ',
    dataOcorrencia: '2026-03-15T10:00:00.000Z',
    sequencia: 1,
    nomeReal: 'João da Silva', // Quebra de LGPD!
    posicao: 1, // Descontinuado na v1.2
  };

  const problemas = validarEvento(eventoComCampoExtra);
  assert.ok(problemas.some((p) => p.includes("campo desconhecido ou proibido")));
  assert.ok(problemas.some((p) => p.includes("'nomeReal'")));
  assert.ok(problemas.some((p) => p.includes("'posicao'")));
});

test('validarEvento deve descontinuar MUDANCA_POSICAO', () => {
  const evento = {
    idEventoOrigem: 'SNT-0003',
    paciente: PAC_A,
    tipo: 'MUDANCA_POSICAO',
    cet: 'CET-SP',
    dataOcorrencia: '2026-03-16T10:00:00.000Z',
    sequencia: 2,
  };

  const problemas = validarEvento(evento);
  assert.ok(problemas.some((p) => p.includes('tipo invalido: MUDANCA_POSICAO')));
});

test('validarDataIsoUtc deve recusar datas impossiveis e formatos quebrados (sem rollover)', () => {
  // 30 de fevereiro nao existe no calendario
  const res1 = validarDataIsoUtc('2026-02-30T10:00:00.000Z');
  assert.equal(res1.valida, false);
  assert.ok(res1.motivo?.includes('inexistente no calendario'));

  // Formato incompleto '2026Z'
  const res2 = validarDataIsoUtc('2026Z');
  assert.equal(res2.valida, false);

  // Formato valido normalizado
  const res3 = validarDataIsoUtc('2026-03-15T10:00:00Z');
  assert.equal(res3.valida, true);
  assert.equal(res3.normalizada, '2026-03-15T10:00:00.000Z');
});

test('validarDataConsulta deve validar queries como /lista?data=...', () => {
  assert.equal(validarDataConsulta('2026-03-15').valida, true);
  assert.equal(validarDataConsulta('abc').valida, false);
  assert.equal(validarDataConsulta('2026-02-30').valida, false);
});

test('FabricFalso v1.2 deve calcular posicao por tempo de espera deterministica', () => {
  const fabric = new FabricFalso();

  // Paciente A incluído mais cedo
  fabric.registrarMovimentacao(
    {
      idEventoOrigem: 'SNT-0001',
      paciente: PAC_A,
      tipo: 'INCLUSAO',
      cet: 'CET-RJ',
      dataOcorrencia: '2026-01-10T10:00:00.000Z',
      sequencia: 1,
    },
    'CET-RJ'
  );

  // Paciente B incluído mais tarde
  fabric.registrarMovimentacao(
    {
      idEventoOrigem: 'SNT-0002',
      paciente: PAC_B,
      tipo: 'INCLUSAO',
      cet: 'CET-SP',
      dataOcorrencia: '2026-01-20T10:00:00.000Z',
      sequencia: 1,
    },
    'CET-SP'
  );

  // Consulta lista em 2026-02-01: Paciente A em 1º, Paciente B em 2º
  const lista1 = fabric.listaNaData('2026-02-01');
  assert.equal(lista1.pacientes[0].paciente, PAC_A);
  assert.equal(lista1.pacientes[0].posicao, 1);
  assert.equal(lista1.pacientes[1].paciente, PAC_B);
  assert.equal(lista1.pacientes[1].posicao, 2);

  // Paciente A é suspenso
  fabric.registrarMovimentacao(
    {
      idEventoOrigem: 'SNT-0003',
      paciente: PAC_A,
      tipo: 'SUSPENSAO',
      cet: 'CET-RJ',
      dataOcorrencia: '2026-02-10T10:00:00.000Z',
      sequencia: 2,
    },
    'CET-RJ'
  );

  // Consulta lista em 2026-02-15: Paciente B sobe para 1º, Paciente A fica com posicao null
  const lista2 = fabric.listaNaData('2026-02-15');
  const pB = lista2.pacientes.find((p) => p.paciente === PAC_B);
  const pA = lista2.pacientes.find((p) => p.paciente === PAC_A);
  assert.equal(pB?.posicao, 1);
  assert.equal(pA?.posicao, null);
  assert.equal(pA?.status, 'SUSPENSO');

  // Paciente A é reativado
  fabric.registrarMovimentacao(
    {
      idEventoOrigem: 'SNT-0004',
      paciente: PAC_A,
      tipo: 'REATIVACAO',
      cet: 'CET-RJ',
      dataOcorrencia: '2026-02-20T10:00:00.000Z',
      sequencia: 3,
    },
    'CET-RJ'
  );

  // Consulta lista em 2026-02-25: Paciente A volta a ser 1º pela sua dataInclusao original!
  const lista3 = fabric.listaNaData('2026-02-25');
  assert.equal(lista3.pacientes[0].paciente, PAC_A);
  assert.equal(lista3.pacientes[0].posicao, 1);
  assert.equal(lista3.pacientes[1].paciente, PAC_B);
  assert.equal(lista3.pacientes[1].posicao, 2);
});

test('FabricFalso deve recusar evento se CET do token for diferente da CET do evento', () => {
  const fabric = new FabricFalso();
  const evento = {
    idEventoOrigem: 'SNT-0010',
    paciente: PAC_C,
    tipo: 'INCLUSAO' as const,
    cet: 'CET-SP' as const,
    dataOcorrencia: '2026-03-15T10:00:00.000Z',
    sequencia: 1,
  };

  assert.throws(
    () => fabric.registrarMovimentacao(evento, 'CET-RJ'),
    (err: any) => err.codigo === 'CET_NAO_AUTORIZADA'
  );
});

// ---------------------------------------------------------------------------
// Contrato v1.3: formato do pseudonimo e do idEventoOrigem
// ---------------------------------------------------------------------------

test('validarEvento deve recusar pseudonimo fora do formato (ex: nome real no campo paciente)', () => {
  const evento = {
    idEventoOrigem: 'SNT-0020',
    paciente: 'Joao da Silva', // dado pessoal dentro do campo paciente
    tipo: 'INCLUSAO',
    cet: 'CET-RJ',
    dataOcorrencia: '2026-03-15T10:00:00.000Z',
    sequencia: 1,
  };
  const problemas = validarEvento(evento);
  assert.ok(problemas.some((p) => p.includes('64 caracteres hexadecimais')));

  // Maiusculas tambem sao recusadas: o HMAC do simulador sai sempre em minusculas
  assert.equal(pseudonimoValido('A'.repeat(64)), false);
  assert.equal(pseudonimoValido(PAC_A), true);
});

test('validarEvento deve recusar idEventoOrigem com caracteres fora do formato', () => {
  const evento = {
    idEventoOrigem: 'SNT 0021; nome=Joao',
    paciente: PAC_A,
    tipo: 'INCLUSAO',
    cet: 'CET-RJ',
    dataOcorrencia: '2026-03-15T10:00:00.000Z',
    sequencia: 1,
  };
  const problemas = validarEvento(evento);
  assert.ok(problemas.some((p) => p.includes('idEventoOrigem')));
});

// ---------------------------------------------------------------------------
// Contrato v1.3: regras de integridade do RegistrarMovimentacao (no chaincode falso)
// ---------------------------------------------------------------------------

// Monta um evento valido do paciente A, trocando so os campos informados
function eventoA(campos: Partial<Evento>): Evento {
  return {
    idEventoOrigem: 'SNT-0100',
    paciente: PAC_A,
    tipo: 'INCLUSAO',
    cet: 'CET-RJ',
    dataOcorrencia: '2026-01-10T10:00:00.000Z',
    sequencia: 1,
    ...campos,
  };
}

// Confere se a gravacao foi recusada com o codigo esperado
function recusaCom(fabric: FabricFalso, evento: Evento, codigo: string) {
  assert.throws(
    () => fabric.registrarMovimentacao(evento, evento.cet),
    (err: any) => err.codigo === codigo && err.message.startsWith(`${codigo}:`)
  );
}

test('FabricFalso deve recusar evento de paciente ainda nao incluido', () => {
  const fabric = new FabricFalso();
  recusaCom(fabric, eventoA({ tipo: 'SUSPENSAO' }), 'TRANSICAO_INVALIDA');
});

test('FabricFalso deve recusar transicoes impossiveis e nada depois da REMOCAO', () => {
  const fabric = new FabricFalso();
  fabric.registrarMovimentacao(eventoA({}), 'CET-RJ');

  // REATIVACAO de quem esta ATIVO
  recusaCom(fabric, eventoA({ idEventoOrigem: 'SNT-0101', tipo: 'REATIVACAO', sequencia: 2, dataOcorrencia: '2026-01-11T10:00:00.000Z' }), 'TRANSICAO_INVALIDA');
  // Segunda INCLUSAO do mesmo paciente
  recusaCom(fabric, eventoA({ idEventoOrigem: 'SNT-0102', sequencia: 2, dataOcorrencia: '2026-01-11T10:00:00.000Z' }), 'TRANSICAO_INVALIDA');

  // REMOCAO valida e depois mais um evento
  fabric.registrarMovimentacao(eventoA({ idEventoOrigem: 'SNT-0103', tipo: 'REMOCAO', motivo: 'transplante', sequencia: 2, dataOcorrencia: '2026-01-12T10:00:00.000Z' }), 'CET-RJ');
  recusaCom(fabric, eventoA({ idEventoOrigem: 'SNT-0104', tipo: 'SUSPENSAO', sequencia: 3, dataOcorrencia: '2026-01-13T10:00:00.000Z' }), 'TRANSICAO_INVALIDA');
});

test('FabricFalso deve recusar evento de CET diferente da que fez a inclusao', () => {
  const fabric = new FabricFalso();
  fabric.registrarMovimentacao(eventoA({}), 'CET-RJ');
  // CET-SP tentando suspender paciente da CET-RJ (token e evento da CET-SP)
  recusaCom(fabric, eventoA({ idEventoOrigem: 'SNT-0105', tipo: 'SUSPENSAO', cet: 'CET-SP', sequencia: 2, dataOcorrencia: '2026-01-11T10:00:00.000Z' }), 'TRANSICAO_INVALIDA');
});

test('FabricFalso deve recusar sequencia pulada e data voltando no tempo', () => {
  const fabric = new FabricFalso();
  fabric.registrarMovimentacao(eventoA({}), 'CET-RJ');
  // Sequencia 3 sem a 2
  recusaCom(fabric, eventoA({ idEventoOrigem: 'SNT-0106', tipo: 'SUSPENSAO', sequencia: 3, dataOcorrencia: '2026-01-11T10:00:00.000Z' }), 'TRANSICAO_INVALIDA');
  // Data anterior a da inclusao
  recusaCom(fabric, eventoA({ idEventoOrigem: 'SNT-0107', tipo: 'SUSPENSAO', sequencia: 2, dataOcorrencia: '2026-01-09T10:00:00.000Z' }), 'TRANSICAO_INVALIDA');
});

test('FabricFalso deve recusar duplicado com o codigo EVENTO_DUPLICADO na mensagem', () => {
  const fabric = new FabricFalso();
  fabric.registrarMovimentacao(eventoA({}), 'CET-RJ');
  recusaCom(fabric, eventoA({}), 'EVENTO_DUPLICADO');
});
