import test from 'node:test';
import assert from 'node:assert/strict';
import { validarEvento, validarDataIsoUtc, validarDataConsulta, pseudonimoValido, Evento } from './validacao';
import { FabricTestes } from './fabricTestes';
import { parsearCets } from './config';

// Pseudonimos de teste no formato do contrato v1.3 (64 caracteres hexadecimais)
const PAC_A = 'a'.repeat(64);
const PAC_B = 'b'.repeat(64);
const PAC_C = 'c'.repeat(64);

test('validarEvento deve aceitar um evento correto do contrato v1.4', () => {
  const eventoValido = {
    idEventoOrigem: 'SNT-0001',
    paciente: PAC_A,
    tipo: 'INCLUSAO',
    cet: 'CET-RJ',
    orgao: 'RIM',
    dataOcorrencia: '2026-10-15T10:00:00.000Z',
    sequencia: 1,
  };

  const problemas = validarEvento(eventoValido);
  assert.equal(problemas.length, 0);
});

test('validarEvento deve recusar orgao invalido ou ausente', () => {
  const eventoSemOrgao = {
    idEventoOrigem: 'SNT-0001',
    paciente: PAC_A,
    tipo: 'INCLUSAO',
    cet: 'CET-RJ',
    dataOcorrencia: '2026-10-15T10:00:00.000Z',
    sequencia: 1,
  };
  const prob1 = validarEvento(eventoSemOrgao);
  assert.ok(prob1.some((p) => p.includes('orgao invalido')));

  const eventoOrgaoInvalido = {
    ...eventoSemOrgao,
    orgao: 'CEREBRO', // Nao e transplante cadastravel no SNT
  };
  const prob2 = validarEvento(eventoOrgaoInvalido);
  assert.ok(prob2.some((p) => p.includes('orgao invalido: CEREBRO')));
});

test('validarEvento deve recusar campos fora do contrato (ex: nomeReal, posicao)', () => {
  const eventoComCampoExtra = {
    idEventoOrigem: 'SNT-0002',
    paciente: PAC_A,
    tipo: 'INCLUSAO',
    cet: 'CET-RJ',
    orgao: 'RIM',
    dataOcorrencia: '2026-10-15T10:00:00.000Z',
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
    orgao: 'RIM',
    dataOcorrencia: '2026-10-16T10:00:00.000Z',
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
  const res3 = validarDataIsoUtc('2026-10-15T10:00:00Z');
  assert.equal(res3.valida, true);
  assert.equal(res3.normalizada, '2026-10-15T10:00:00.000Z');
});

test('validarDataConsulta deve validar queries como /lista?data=...', () => {
  assert.equal(validarDataConsulta('2026-10-15').valida, true);
  assert.equal(validarDataConsulta('abc').valida, false);
  assert.equal(validarDataConsulta('2026-02-30').valida, false);
});

test('FabricTestes v1.4 deve calcular posicao por tempo de espera deterministica por orgao', () => {
  const fabric = new FabricTestes();

  // Paciente A (RIM) incluído mais cedo
  fabric.registrarMovimentacao(
    {
      idEventoOrigem: 'SNT-0001',
      paciente: PAC_A,
      tipo: 'INCLUSAO',
      cet: 'CET-RJ',
      orgao: 'RIM',
      dataOcorrencia: '2026-08-10T10:00:00.000Z',
      sequencia: 1,
    },
    'CET-RJ'
  );

  // Paciente B (RIM) incluído mais tarde
  fabric.registrarMovimentacao(
    {
      idEventoOrigem: 'SNT-0002',
      paciente: PAC_B,
      tipo: 'INCLUSAO',
      cet: 'CET-SP',
      orgao: 'RIM',
      dataOcorrencia: '2026-08-20T10:00:00.000Z',
      sequencia: 1,
    },
    'CET-SP'
  );

  // Paciente C (FIGADO) incluído no meio
  fabric.registrarMovimentacao(
    {
      idEventoOrigem: 'SNT-0005',
      paciente: PAC_C,
      tipo: 'INCLUSAO',
      cet: 'CET-RJ',
      orgao: 'FIGADO',
      dataOcorrencia: '2026-08-15T10:00:00.000Z',
      sequencia: 1,
    },
    'CET-RJ'
  );

  // Consulta lista em 2026-09-01: Paciente A em 1º de RIM, Paciente B em 2º de RIM, Paciente C em 1º de FIGADO!
  const lista1 = fabric.listaNaData('2026-09-01');
  const pA = lista1.pacientes.find((p) => p.paciente === PAC_A);
  const pB = lista1.pacientes.find((p) => p.paciente === PAC_B);
  const pC = lista1.pacientes.find((p) => p.paciente === PAC_C);

  assert.equal(pA?.posicao, 1);
  assert.equal(pA?.orgao, 'RIM');
  assert.equal(pB?.posicao, 2);
  assert.equal(pB?.orgao, 'RIM');
  assert.equal(pC?.posicao, 1);
  assert.equal(pC?.orgao, 'FIGADO');

  // Filtro por orgao RIM
  const listaRim = fabric.listaNaData('2026-09-01', 'RIM');
  assert.equal(listaRim.totalPacientes, 2);
  assert.ok(listaRim.pacientes.every((p) => p.orgao === 'RIM'));

  // Filtro por orgao FIGADO
  const listaFigado = fabric.listaNaData('2026-09-01', 'FIGADO');
  assert.equal(listaFigado.totalPacientes, 1);
  assert.equal(listaFigado.pacientes[0].paciente, PAC_C);
  assert.equal(listaFigado.pacientes[0].posicao, 1);

  // Paciente A é suspenso
  fabric.registrarMovimentacao(
    {
      idEventoOrigem: 'SNT-0003',
      paciente: PAC_A,
      tipo: 'SUSPENSAO',
      cet: 'CET-RJ',
      orgao: 'RIM',
      dataOcorrencia: '2026-09-10T10:00:00.000Z',
      sequencia: 2,
    },
    'CET-RJ'
  );

  // Consulta lista em 2026-09-15: Paciente B sobe para 1º de RIM, Paciente A fica com posicao null
  const lista2 = fabric.listaNaData('2026-09-15');
  const pB2 = lista2.pacientes.find((p) => p.paciente === PAC_B);
  const pA2 = lista2.pacientes.find((p) => p.paciente === PAC_A);
  assert.equal(pB2?.posicao, 1);
  assert.equal(pA2?.posicao, null);
  assert.equal(pA2?.status, 'SUSPENSO');

  // Paciente A é reativado
  fabric.registrarMovimentacao(
    {
      idEventoOrigem: 'SNT-0004',
      paciente: PAC_A,
      tipo: 'REATIVACAO',
      cet: 'CET-RJ',
      orgao: 'RIM',
      dataOcorrencia: '2026-09-20T10:00:00.000Z',
      sequencia: 3,
    },
    'CET-RJ'
  );

  // Consulta lista em 2026-09-25: Paciente A volta a ser 1º de RIM pela sua dataInclusao original!
  const lista3 = fabric.listaNaData('2026-09-25');
  const pA3 = lista3.pacientes.find((p) => p.paciente === PAC_A);
  const pB3 = lista3.pacientes.find((p) => p.paciente === PAC_B);
  assert.equal(pA3?.posicao, 1);
  assert.equal(pB3?.posicao, 2);
});

test('FabricTestes deve recusar evento se CET do token for diferente da CET do evento', () => {
  const fabric = new FabricTestes();
  const evento = {
    idEventoOrigem: 'SNT-0010',
    paciente: PAC_C,
    tipo: 'INCLUSAO' as const,
    cet: 'CET-SP' as const,
    orgao: 'RIM' as const,
    dataOcorrencia: '2026-10-15T10:00:00.000Z',
    sequencia: 1,
  };

  assert.throws(
    () => fabric.registrarMovimentacao(evento, 'CET-RJ'),
    (err: any) => err.codigo === 'CET_NAO_AUTORIZADA'
  );
});

// ---------------------------------------------------------------------------
// Contrato v1.4: formato do pseudonimo e do idEventoOrigem
// ---------------------------------------------------------------------------

test('validarEvento deve recusar pseudonimo fora do formato (ex: nome real no campo paciente)', () => {
  const evento = {
    idEventoOrigem: 'SNT-0020',
    paciente: 'Joao da Silva', // dado pessoal dentro do campo paciente
    tipo: 'INCLUSAO',
    cet: 'CET-RJ',
    orgao: 'RIM',
    dataOcorrencia: '2026-10-15T10:00:00.000Z',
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
    orgao: 'RIM',
    dataOcorrencia: '2026-10-15T10:00:00.000Z',
    sequencia: 1,
  };
  const problemas = validarEvento(evento);
  assert.ok(problemas.some((p) => p.includes('idEventoOrigem')));
});

// ---------------------------------------------------------------------------
// Contrato v1.4: regras de integridade do RegistrarMovimentacao (no chaincode falso)
// ---------------------------------------------------------------------------

// Monta um evento valido do paciente A, trocando so os campos informados
function eventoA(campos: Partial<Evento>): Evento {
  return {
    idEventoOrigem: 'SNT-0100',
    paciente: PAC_A,
    tipo: 'INCLUSAO',
    cet: 'CET-RJ',
    orgao: 'RIM',
    dataOcorrencia: '2026-08-10T10:00:00.000Z',
    sequencia: 1,
    ...campos,
  };
}

// Confere se a gravacao foi recusada com o codigo esperado
function recusaCom(fabric: FabricTestes, evento: Evento, codigo: string) {
  assert.throws(
    () => fabric.registrarMovimentacao(evento, evento.cet),
    (err: any) => err.codigo === codigo && err.message.startsWith(`${codigo}:`)
  );
}

test('FabricTestes deve recusar evento de paciente ainda nao incluido', () => {
  const fabric = new FabricTestes();
  recusaCom(fabric, eventoA({ tipo: 'SUSPENSAO' }), 'TRANSICAO_INVALIDA');
});

test('FabricTestes deve recusar transicoes impossiveis e nada depois da REMOCAO', () => {
  const fabric = new FabricTestes();
  fabric.registrarMovimentacao(eventoA({}), 'CET-RJ');

  // REATIVACAO de quem esta ATIVO
  recusaCom(fabric, eventoA({ idEventoOrigem: 'SNT-0101', tipo: 'REATIVACAO', sequencia: 2, dataOcorrencia: '2026-08-11T10:00:00.000Z' }), 'TRANSICAO_INVALIDA');
  // Segunda INCLUSAO do mesmo paciente
  recusaCom(fabric, eventoA({ idEventoOrigem: 'SNT-0102', sequencia: 2, dataOcorrencia: '2026-08-11T10:00:00.000Z' }), 'TRANSICAO_INVALIDA');

  // REMOCAO valida e depois mais um evento
  fabric.registrarMovimentacao(eventoA({ idEventoOrigem: 'SNT-0103', tipo: 'REMOCAO', motivo: 'transplante', sequencia: 2, dataOcorrencia: '2026-08-12T10:00:00.000Z' }), 'CET-RJ');
  recusaCom(fabric, eventoA({ idEventoOrigem: 'SNT-0104', tipo: 'SUSPENSAO', sequencia: 3, dataOcorrencia: '2026-08-13T10:00:00.000Z' }), 'TRANSICAO_INVALIDA');
});

test('FabricTestes deve recusar evento de CET diferente da que fez a inclusao', () => {
  const fabric = new FabricTestes();
  fabric.registrarMovimentacao(eventoA({}), 'CET-RJ');
  // CET-SP tentando suspender paciente da CET-RJ (token e evento da CET-SP)
  recusaCom(fabric, eventoA({ idEventoOrigem: 'SNT-0105', tipo: 'SUSPENSAO', cet: 'CET-SP', sequencia: 2, dataOcorrencia: '2026-08-11T10:00:00.000Z' }), 'TRANSICAO_INVALIDA');
});

test('FabricTestes deve recusar sequencia pulada e data voltando no tempo', () => {
  const fabric = new FabricTestes();
  fabric.registrarMovimentacao(eventoA({}), 'CET-RJ');
  // Sequencia 3 sem a 2
  recusaCom(fabric, eventoA({ idEventoOrigem: 'SNT-0106', tipo: 'SUSPENSAO', sequencia: 3, dataOcorrencia: '2026-08-11T10:00:00.000Z' }), 'TRANSICAO_INVALIDA');
  // Data anterior a da inclusao
  recusaCom(fabric, eventoA({ idEventoOrigem: 'SNT-0107', tipo: 'SUSPENSAO', sequencia: 2, dataOcorrencia: '2026-08-09T10:00:00.000Z' }), 'TRANSICAO_INVALIDA');
});

test('FabricTestes deve recusar orgao diferente do cadastrado na inclusao (Regra 8)', () => {
  const fabric = new FabricTestes();
  fabric.registrarMovimentacao(eventoA({ orgao: 'RIM' }), 'CET-RJ');
  // Tentando suspender com orgao FIGADO
  recusaCom(fabric, eventoA({ idEventoOrigem: 'SNT-0108', tipo: 'SUSPENSAO', orgao: 'FIGADO', sequencia: 2, dataOcorrencia: '2026-08-11T10:00:00.000Z' }), 'DADOS_INVALIDOS');
});

test('FabricTestes deve recusar duplicado com o codigo EVENTO_DUPLICADO na mensagem', () => {
  const fabric = new FabricTestes();
  fabric.registrarMovimentacao(eventoA({}), 'CET-RJ');
  recusaCom(fabric, eventoA({}), 'EVENTO_DUPLICADO');
});

test('validarEvento aceita qualquer CET-UF valida e recusa siglas fora do padrao (v1.5)', () => {
  assert.equal(
    validarEvento({
      idEventoOrigem: 'SNT-MG-1',
      paciente: PAC_A,
      tipo: 'INCLUSAO',
      cet: 'CET-MG',
      orgao: 'RIM',
      dataOcorrencia: '2026-10-15T10:00:00.000Z',
      sequencia: 1,
    }).length,
    0
  );

  for (const invalida of ['CET-12', 'MG', 'cet-mg', 'CET-RIO', '']) {
    const problemas = validarEvento({
      idEventoOrigem: 'SNT-MG-2',
      paciente: PAC_A,
      tipo: 'INCLUSAO',
      cet: invalida,
      orgao: 'RIM',
      dataOcorrencia: '2026-10-15T10:00:00.000Z',
      sequencia: 1,
    });
    assert.ok(problemas.some((p) => p.includes('cet invalida')));
  }
});

test('parsearCets aceita JSON valido e recusa configuracao malformada (v1.5)', () => {
  const cets = parsearCets(
    JSON.stringify([
      { sigla: 'CET-RJ', mspId: 'CetRjMSP', dominio: 'cetrj', endpoint: 'peer0.cetrj:7051', token: 'tok-rj' },
      { sigla: 'CET-MG', mspId: 'CetMgMSP', dominio: 'cetmg', endpoint: '192.168.56.10:10051', token: 'tok-mg' },
    ])
  );
  assert.equal(cets.length, 2);
  assert.equal(cets[1].nome, 'CET-MG');
  assert.equal(cets[1].endpoint, '192.168.56.10:10051');

  assert.throws(() => parsearCets('nao-eh-json'), /JSON valido/);
  assert.throws(() => parsearCets('[]'), /array JSON nao vazio/);
  assert.throws(
    () => parsearCets(JSON.stringify([{ sigla: 'INVALIDA', mspId: 'X', dominio: 'x', endpoint: 'x:1', token: 't' }])),
    /sigla\/nome invalido/
  );
});

test('FabricTestes lista CETs configuradas e recusa CET nao configurada (v1.5)', () => {
  const fabric = new FabricTestes();
  const cets = fabric.listarCets();
  assert.deepEqual(
    cets.map((c) => c.sigla),
    ['CET-RJ', 'CET-SP']
  );
  assert.ok(cets.every((c) => c.ativa === true));

  assert.throws(
    () => fabric.registrarMovimentacao(eventoA({ cet: 'CET-MG' }), 'CET-MG'),
    (err: any) => err.codigo === 'CET_NAO_AUTORIZADA'
  );
});
