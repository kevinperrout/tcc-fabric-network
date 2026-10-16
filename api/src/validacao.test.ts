import test from 'node:test';
import assert from 'node:assert/strict';
import { validarEvento } from './validacao';
import { FabricFalso } from './fabricFalso';

test('validarEvento deve aceitar um evento correto', () => {
  const eventoValido = {
    idEventoOrigem: 'SNT-0001',
    paciente: 'hash-pseudonimo-123',
    tipo: 'INCLUSAO',
    cet: 'CET-RJ',
    dataOcorrencia: '2026-03-15T10:00:00Z',
    sequencia: 1,
  };

  const problemas = validarEvento(eventoValido);
  assert.equal(problemas.length, 0);
});

test('validarEvento deve recusar campos faltantes ou invalidos', () => {
  const eventoInvalido = {
    idEventoOrigem: '',
    paciente: '',
    tipo: 'TIPO_INEXISTENTE',
    cet: 'CET-MG',
    dataOcorrencia: '2026-03-15 10:00:00', // nao esta em ISO nem termina com Z
    sequencia: 0,
  };

  const problemas = validarEvento(eventoInvalido);
  assert.ok(problemas.length >= 5);
});

test('validarEvento deve exigir posicao para MUDANCA_POSICAO', () => {
  const evento = {
    idEventoOrigem: 'SNT-0002',
    paciente: 'hash-pseudonimo-123',
    tipo: 'MUDANCA_POSICAO',
    cet: 'CET-SP',
    dataOcorrencia: '2026-03-16T10:00:00Z',
    sequencia: 2,
  };

  const problemas = validarEvento(evento);
  assert.ok(problemas.some((p) => p.includes('posicao e obrigatoria')));
});

test('FabricFalso deve gravar e recusar duplicatas', () => {
  const fabric = new FabricFalso();
  const evento = {
    idEventoOrigem: 'SNT-0009',
    paciente: 'hash-paciente-a',
    tipo: 'INCLUSAO' as const,
    cet: 'CET-RJ' as const,
    dataOcorrencia: '2026-03-15T10:00:00Z',
    sequencia: 1,
  };

  // Primeira gravacao deve ter sucesso
  const res1 = fabric.registrarMovimentacao(evento, 'CET-RJ');
  assert.ok(res1.txId);
  assert.equal(res1.txId.length, 64);

  // Segunda gravacao com mesmo idEventoOrigem deve falhar (idempotencia)
  assert.throws(
    () => fabric.registrarMovimentacao(evento, 'CET-RJ'),
    (err: any) => err.codigo === 'EVENTO_DUPLICADO'
  );
});

test('FabricFalso deve recusar evento se CET do token for diferente da CET do evento', () => {
  const fabric = new FabricFalso();
  const evento = {
    idEventoOrigem: 'SNT-0010',
    paciente: 'hash-paciente-b',
    tipo: 'INCLUSAO' as const,
    cet: 'CET-SP' as const, // Evento diz CET-SP
    dataOcorrencia: '2026-03-15T10:00:00Z',
    sequencia: 1,
  };

  // Mas o token informado e da CET-RJ
  assert.throws(
    () => fabric.registrarMovimentacao(evento, 'CET-RJ'),
    (err: any) => err.codigo === 'CET_NAO_AUTORIZADA'
  );
});

test('normalizacao de dataOcorrencia deve produzir formato canonico ISO 8601 com milissegundos', () => {
  const dataSemMs = '2026-03-15T10:00:00Z';
  const normalizada = new Date(dataSemMs).toISOString();
  assert.equal(normalizada, '2026-03-15T10:00:00.000Z');
  assert.equal(normalizada.length, 24);
  assert.ok(normalizada.endsWith('.000Z'));
});
