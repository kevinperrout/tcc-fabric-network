// Testes da traducao dos erros da rede Fabric para os codigos do contrato (sem precisar da rede).
// Os textos abaixo sao iguais aos que o peer devolveu nos testes com a rede de verdade.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { traduzirErro, nomeDoStatus } from './fabricReal';

// Imita o erro da biblioteca fabric-gateway: mensagem principal + lista "details" de cada peer
function erroDoGateway(code: number, message: string, detalhes: string[]) {
  return { code, message, details: detalhes.map((m) => ({ address: 'peer', mspId: 'Org3MSP', message: m })) };
}

test('codigo do chaincode dentro de details vira o codigo do erro', () => {
  const e = traduzirErro(
    erroDoGateway(10, '10 ABORTED: failed to endorse transaction, see attached details for more info', [
      'chaincode response 500, TRANSICAO_INVALIDA: REATIVACAO não é permitido para paciente ATIVO',
    ])
  );
  assert.equal(e.codigo, 'TRANSICAO_INVALIDA');
  assert.equal(e.message, 'TRANSICAO_INVALIDA: REATIVACAO não é permitido para paciente ATIVO');
});

test('os quatro codigos do contrato sao reconhecidos', () => {
  for (const codigo of ['DADOS_INVALIDOS', 'CET_NAO_AUTORIZADA', 'EVENTO_DUPLICADO', 'TRANSICAO_INVALIDA']) {
    const e = traduzirErro(erroDoGateway(10, 'falhou', [`chaincode response 500, ${codigo}: texto`]));
    assert.equal(e.codigo, codigo);
  }
});

test('peer fora do ar vira REDE_INDISPONIVEL (a API responde 503)', () => {
  assert.equal(traduzirErro(erroDoGateway(14, '14 UNAVAILABLE: No connection established', [])).codigo, 'REDE_INDISPONIVEL');
  assert.equal(traduzirErro(erroDoGateway(4, '4 DEADLINE_EXCEEDED', [])).codigo, 'REDE_INDISPONIVEL');
});

test('erro desconhecido vira ERRO_FABRIC com o texto do peer', () => {
  const e = traduzirErro(erroDoGateway(2, '2 UNKNOWN: evaluate call to endorser returned error', ['no such block number [999] in index']));
  assert.equal(e.codigo, 'ERRO_FABRIC');
  assert.match(e.message, /no such block number/);
});

test('erro ja traduzido passa sem mudar', () => {
  const original: any = new Error('x');
  original.codigo = 'TRANSACAO_INVALIDADA';
  assert.equal(traduzirErro(original), original);
});

test('nome do codigo de validacao da transacao', () => {
  assert.equal(nomeDoStatus(0), 'VALID');
  assert.equal(nomeDoStatus(10), 'ENDORSEMENT_POLICY_FAILURE');
  assert.equal(nomeDoStatus(11), 'MVCC_READ_CONFLICT');
});
