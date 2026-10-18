import test from 'node:test';
import assert from 'node:assert/strict';
import { validarEvento, validarDataIsoUtc, validarDataConsulta } from './validacao';
import { FabricFalso } from './fabricFalso';

test('validarEvento deve aceitar um evento correto do contrato v1.2', () => {
  const eventoValido = {
    idEventoOrigem: 'SNT-0001',
    paciente: 'hash-pseudonimo-123',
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
    paciente: 'hash-pseudonimo-123',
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
    paciente: 'hash-pseudonimo-123',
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
      paciente: 'paciente-A',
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
      paciente: 'paciente-B',
      tipo: 'INCLUSAO',
      cet: 'CET-SP',
      dataOcorrencia: '2026-01-20T10:00:00.000Z',
      sequencia: 1,
    },
    'CET-SP'
  );

  // Consulta lista em 2026-02-01: Paciente A em 1º, Paciente B em 2º
  const lista1 = fabric.listaNaData('2026-02-01');
  assert.equal(lista1.pacientes[0].paciente, 'paciente-A');
  assert.equal(lista1.pacientes[0].posicao, 1);
  assert.equal(lista1.pacientes[1].paciente, 'paciente-B');
  assert.equal(lista1.pacientes[1].posicao, 2);

  // Paciente A é suspenso
  fabric.registrarMovimentacao(
    {
      idEventoOrigem: 'SNT-0003',
      paciente: 'paciente-A',
      tipo: 'SUSPENSAO',
      cet: 'CET-RJ',
      dataOcorrencia: '2026-02-10T10:00:00.000Z',
      sequencia: 2,
    },
    'CET-RJ'
  );

  // Consulta lista em 2026-02-15: Paciente B sobe para 1º, Paciente A fica com posicao null
  const lista2 = fabric.listaNaData('2026-02-15');
  const pB = lista2.pacientes.find((p) => p.paciente === 'paciente-B');
  const pA = lista2.pacientes.find((p) => p.paciente === 'paciente-A');
  assert.equal(pB?.posicao, 1);
  assert.equal(pA?.posicao, null);
  assert.equal(pA?.status, 'SUSPENSO');

  // Paciente A é reativado
  fabric.registrarMovimentacao(
    {
      idEventoOrigem: 'SNT-0004',
      paciente: 'paciente-A',
      tipo: 'REATIVACAO',
      cet: 'CET-RJ',
      dataOcorrencia: '2026-02-20T10:00:00.000Z',
      sequencia: 3,
    },
    'CET-RJ'
  );

  // Consulta lista em 2026-02-25: Paciente A volta a ser 1º pela sua dataInclusao original!
  const lista3 = fabric.listaNaData('2026-02-25');
  assert.equal(lista3.pacientes[0].paciente, 'paciente-A');
  assert.equal(lista3.pacientes[0].posicao, 1);
  assert.equal(lista3.pacientes[1].paciente, 'paciente-B');
  assert.equal(lista3.pacientes[1].posicao, 2);
});

test('FabricFalso deve recusar evento se CET do token for diferente da CET do evento', () => {
  const fabric = new FabricFalso();
  const evento = {
    idEventoOrigem: 'SNT-0010',
    paciente: 'hash-paciente-b',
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
