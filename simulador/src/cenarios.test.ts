import test from 'node:test';
import assert from 'node:assert/strict';
import { gerar100EventosCoerentes } from './cenarios';
import { calcularPseudonimo } from './pseudonimo';
import { validarEvento } from '../../api/src/validacao';

test('deve calcular pseudonimos determinísticos e seguros com HMAC', () => {
  const segredo = 'segredo-teste-123';
  const p1 = calcularPseudonimo('PAC-001', segredo);
  const p2 = calcularPseudonimo('PAC-001', segredo);
  const p3 = calcularPseudonimo('PAC-002', segredo);

  assert.equal(p1, p2, 'Mesmo identificador com mesmo segredo deve gerar o mesmo pseudonimo');
  assert.notEqual(p1, p3, 'Identificadores diferentes devem gerar pseudonimos diferentes');
  assert.equal(p1.length, 64, 'Pseudonimo deve ser um hash hexadecimal de 64 caracteres');
});

test('deve gerar exatamente 100 eventos coerentes', () => {
  const segredo = 'segredo-teste-123';
  const eventos = gerar100EventosCoerentes(segredo);

  // 1. Total exato de 100 eventos
  assert.equal(eventos.length, 100, 'Deve gerar exatamente 100 eventos');

  // 2. Unicidade de idEventoOrigem
  const ids = new Set(eventos.map((e) => e.idEventoOrigem));
  assert.equal(ids.size, 100, 'Todos os 100 idEventoOrigem devem ser unicos');

  // 3. Validacao contratual de cada evento com a funcao oficial de validacao da API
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
