import test from 'node:test';
import assert from 'node:assert/strict';
import { gerar100EventosCoerentes } from './cenarios';
import { calcularPseudonimo } from './pseudonimo';
import { validarEvento } from '../../api/src/validacao';
import { FabricTestes } from '../../api/src/fabricTestes';

test('deve calcular pseudonimos determinísticos e seguros com HMAC', () => {
  const segredo = 'segredo-teste-123';
  const p1 = calcularPseudonimo('PAC-001', segredo);
  const p2 = calcularPseudonimo('PAC-001', segredo);
  const p3 = calcularPseudonimo('PAC-002', segredo);

  assert.equal(p1, p2, 'Mesmo identificador com mesmo segredo deve gerar o mesmo pseudonimo');
  assert.notEqual(p1, p3, 'Identificadores diferentes devem gerar pseudonimos diferentes');
  assert.equal(p1.length, 64, 'Pseudonimo deve ser um hash hexadecimal de 64 caracteres');
});

test('deve gerar exatamente 100 eventos coerentes sob o contrato v1.2', () => {
  const segredo = 'segredo-teste-123';
  const eventos = gerar100EventosCoerentes(segredo);

  // 1. Total exato de 100 eventos
  assert.equal(eventos.length, 100, 'Deve gerar exatamente 100 eventos');

  // 2. Unicidade de idEventoOrigem
  const ids = new Set(eventos.map((e) => e.idEventoOrigem));
  assert.equal(ids.size, 100, 'Todos os 100 idEventoOrigem devem ser unicos');

  // 3. Validacao contratual de cada evento com a funcao oficial de validacao da API v1.2
  for (const evento of eventos) {
    const problemas = validarEvento(evento);
    assert.equal(
      problemas.length,
      0,
      `Evento ${evento.idEventoOrigem} invalido: ${problemas.join(', ')}`
    );
  }

  // 4. Coerencia clinica por paciente
  const eventosPorPaciente = new Map<string, typeof eventos>();
  for (const e of eventos) {
    const lista = eventosPorPaciente.get(e.paciente) || [];
    lista.push(e);
    eventosPorPaciente.set(e.paciente, lista);
  }

  for (const [paciente, lista] of eventosPorPaciente.entries()) {
    // Primeiro evento DEVE ser INCLUSAO
    assert.equal(
      lista[0].tipo,
      'INCLUSAO',
      `O primeiro evento do paciente ${paciente} deve ser sempre INCLUSAO`
    );
    assert.equal(lista[0].sequencia, 1, 'Primeira sequencia deve ser 1');

    // Sequencias e datas devem ser estritamente crescentes
    for (let i = 1; i < lista.length; i++) {
      const anterior = lista[i - 1];
      const atual = lista[i];

      assert.equal(
        atual.sequencia,
        anterior.sequencia + 1,
        `Sequencia do paciente ${paciente} deve ser incremental (+1)`
      );

      assert.ok(
        atual.dataOcorrencia > anterior.dataOcorrencia,
        `Data do evento ${atual.idEventoOrigem} deve ser posterior ao evento anterior ${anterior.idEventoOrigem}`
      );

      // Nao pode haver eventos apos uma REMOCAO
      assert.notEqual(
        anterior.tipo,
        'REMOCAO',
        `Paciente ${paciente} recebeu evento apos ter sido removido da fila`
      );
    }
  }
});

test('FabricTestes deve derivar posicoes unicas de 1 a 24 para os pacientes ativos ao final', () => {
  const segredo = 'segredo-teste-123';
  const eventos = gerar100EventosCoerentes(segredo);
  const fabric = new FabricTestes();

  for (const evento of eventos) {
    fabric.registrarMovimentacao(evento, evento.cet);
  }

  // Consulta estado final da fila apos todos os 100 eventos
  const estadoFinal = fabric.listaNaData('2026-11-18');

  const ativos = estadoFinal.pacientes.filter((p) => p.status === 'ATIVO');
  const suspensos = estadoFinal.pacientes.filter((p) => p.status === 'SUSPENSO');
  const removidos = estadoFinal.pacientes.filter((p) => p.status === 'REMOVIDO');

  assert.equal(ativos.length, 24, 'Devem restar 24 pacientes ativos');
  assert.equal(suspensos.length, 4, 'Devem restar 4 pacientes suspensos');
  assert.equal(removidos.length, 8, 'Devem haver 8 pacientes removidos');

  // Posicoes dos ativos devem ser consecutivas de 1 a N dentro de cada orgao (v1.4)
  const orgaosAtivos = new Set(ativos.map((p) => p.orgao));
  assert.ok(orgaosAtivos.size > 1, 'Devem haver pacientes ativos em múltiplos órgãos');

  for (const orgao of orgaosAtivos) {
    const doOrgao = ativos.filter((p) => p.orgao === orgao);
    const posicoes = doOrgao.map((p) => p.posicao as number).sort((a, b) => a - b);
    const esperado = Array.from({ length: doOrgao.length }, (_, i) => i + 1);
    assert.deepEqual(posicoes, esperado, `Posicoes dos ativos de ${orgao} devem ser de 1 a ${doOrgao.length}`);
  }

  // Suspensos e removidos devem ter posicao null
  for (const s of suspensos) {
    assert.equal(s.posicao, null, 'Paciente suspenso deve ter posicao nula');
  }
  for (const r of removidos) {
    assert.equal(r.posicao, null, 'Paciente removido deve ter posicao nula');
    assert.ok(r.motivoRemocao === 'transplante' || r.motivoRemocao === 'obito');
  }
});
