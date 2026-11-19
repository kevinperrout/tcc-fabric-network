// Testes do chaincode sem precisar da rede Fabric.
//
// Em vez do peer de verdade, usamos um "ledger de mentira" (LedgerFalso): um Map em memória que
// imita as funções do Fabric que o chaincode usa (getState, putState, consultas...).
// Assim cada regra é testada em milissegundos.
//
// Rodar com: npm test

import test from 'node:test';
import assert from 'node:assert/strict';
import { MovimentacaoContrato } from './movimentacao';

// ---------------------------------------------------------------------------
// Ledger de mentira
// ---------------------------------------------------------------------------

// Transforma uma lista de valores num "iterador" igual ao que o Fabric devolve
function iterador(itens: { key: string; value: Buffer }[]) {
  let i = 0;
  return {
    async next() {
      if (i < itens.length) {
        return { value: itens[i++], done: false };
      }
      return { value: undefined, done: true };
    },
    async close() {},
  };
}

class LedgerFalso {
  estado = new Map<string, Buffer>();
  gravacoes: string[] = []; // tudo que foi gravado, na ordem (para comparar dois peers)
  numeroTx = 0;
  msp = 'CetRjMSP'; // organização de quem "assina" a próxima transação
  hfType: string | null = 'client'; // atributo hf.Type do certificado de quem assina

  // Monta o ctx que o chaincode recebe em cada transação
  ctx(): any {
    this.numeroTx++;
    const txId = `tx${String(this.numeroTx).padStart(4, '0')}`;
    // Horário da transação: fixo e crescente, como se viesse do Fabric
    const horario = new Date(Date.UTC(2026, 9, 18, 12, 0, this.numeroTx));
    return {
      clientIdentity: {
        getMSPID: () => this.msp,
        getAttributeValue: (nome: string) => (nome === 'hf.Type' ? this.hfType : null),
      },
      stub: {
        getTxID: () => txId,
        getDateTimestamp: () => horario,
        setEvent: () => {},
        getState: async (chave: string) => this.estado.get(chave) || Buffer.alloc(0),
        putState: async (chave: string, valor: Buffer) => {
          this.estado.set(chave, valor);
          this.gravacoes.push(`${chave}=${valor.toString()}`);
        },
        getStateByRange: async (inicio: string, fim: string) =>
          iterador(
            [...this.estado.keys()]
              .filter((k) => k >= inicio && k < fim)
              .sort()
              .map((k) => ({ key: k, value: this.estado.get(k)! }))
          ),
        // Só entende a consulta que o chaincode faz: docType + dataOcorrencia <= limite
        getQueryResult: async (consulta: string) => {
          const { selector } = JSON.parse(consulta);
          const itens = [];
          for (const [k, v] of this.estado) {
            const doc = JSON.parse(v.toString());
            if (doc.docType === selector.docType && doc.dataOcorrencia <= selector.dataOcorrencia.$lte) {
              itens.push({ key: k, value: v });
            }
          }
          return iterador(itens);
        },
      },
    };
  }

  ler(chave: string): any {
    const v = this.estado.get(chave);
    return v ? JSON.parse(v.toString()) : null;
  }
}

// ---------------------------------------------------------------------------
// Dados de teste
// ---------------------------------------------------------------------------

const A = 'a'.repeat(64);
const B = 'b'.repeat(64);
const C = 'c'.repeat(64);
const cc = new MovimentacaoContrato();

// Monta o JSON de um evento, trocando só os campos informados
function evento(campos: Record<string, any>): string {
  return JSON.stringify({
    idEventoOrigem: 'SNT-0001',
    paciente: A,
    tipo: 'INCLUSAO',
    cet: 'CET-RJ',
    orgao: 'RIM',
    dataOcorrencia: '2026-08-10T10:00:00.000Z',
    sequencia: 1,
    ...campos,
  });
}

// Grava um evento assinando como a organização informada
async function registrar(ledger: LedgerFalso, json: string, msp = 'CetRjMSP', hfType = 'client') {
  ledger.msp = msp;
  ledger.hfType = hfType;
  return JSON.parse(await cc.RegistrarMovimentacao(ledger.ctx(), json));
}

// Confere se a gravação foi recusada com o código esperado no começo da mensagem
async function recusa(ledger: LedgerFalso, json: string, codigo: string, msp = 'CetRjMSP', hfType = 'client') {
  ledger.msp = msp;
  ledger.hfType = hfType;
  await assert.rejects(cc.RegistrarMovimentacao(ledger.ctx(), json), (e: any) => e.message.startsWith(`${codigo}:`));
}

async function credenciar(
  ledger: LedgerFalso,
  mspId: string,
  sigla: string,
  callerMsp = 'SntMSP',
  hfType: string | null = 'admin'
) {
  ledger.msp = callerMsp;
  ledger.hfType = hfType;
  return JSON.parse(await cc.CredenciarCet(ledger.ctx(), mspId, sigla));
}

async function descredenciar(
  ledger: LedgerFalso,
  mspId: string,
  callerMsp = 'SntMSP',
  hfType: string | null = 'admin'
) {
  ledger.msp = callerMsp;
  ledger.hfType = hfType;
  return JSON.parse(await cc.DescredenciarCet(ledger.ctx(), mspId));
}

async function listarCets(ledger: LedgerFalso) {
  return JSON.parse(await cc.ListarCets(ledger.ctx()));
}

async function credenciarPadrao(ledger: LedgerFalso): Promise<LedgerFalso> {
  await credenciar(ledger, 'CetRjMSP', 'CET-RJ');
  await credenciar(ledger, 'CetSpMSP', 'CET-SP');
  return ledger;
}

async function lista(ledger: LedgerFalso, data: string) {
  return JSON.parse(await cc.ListaNaData(ledger.ctx(), data));
}

async function historico(ledger: LedgerFalso, paciente: string, data: string) {
  return JSON.parse(await cc.LinhaDoTempo(ledger.ctx(), paciente, data));
}

// ---------------------------------------------------------------------------
// Gravação
// ---------------------------------------------------------------------------

test('grava a INCLUSAO, o resumo do paciente e o marcador do idEventoOrigem', async () => {
  const ledger = await credenciarPadrao(new LedgerFalso());
  const resposta = await registrar(ledger, evento({}));

  assert.equal(resposta.txId, 'tx0003');
  assert.equal(resposta.timestamp, '2026-10-18T12:00:03.000Z'); // horário da transação, não do computador

  const ev = ledger.ler(`PAC#${A}#SNT-0001`);
  assert.equal(ev.docType, 'evento');
  assert.equal(ev.txId, 'tx0003');
  assert.equal(ev.motivo, null);

  const pac = ledger.ler(`PAC#${A}`);
  assert.equal(pac.docType, 'paciente');
  assert.equal(pac.status, 'ATIVO');
  assert.equal(pac.cet, 'CET-RJ');
  assert.equal(pac.dataInclusao, '2026-08-10T10:00:00.000Z');
  assert.equal(pac.ultimaSequencia, 1);

  assert.deepEqual(ledger.ler('EVT#SNT-0001'), { docType: 'marcador', paciente: A });
});

test('dois peers com a mesma transação gravam exatamente os mesmos bytes', async () => {
  // Na rede, o peer do SNT e o da CET executam o chaincode separados.
  // Se o resultado for diferente em um byte, o Fabric recusa a transação.
  const peerCet = await credenciarPadrao(new LedgerFalso());
  const peerSnt = await credenciarPadrao(new LedgerFalso());
  await registrar(peerCet, evento({}));
  await registrar(peerSnt, evento({}));
  assert.deepEqual(peerCet.gravacoes, peerSnt.gravacoes);
});

// ---------------------------------------------------------------------------
// Regra 1: formato (DADOS_INVALIDOS)
// ---------------------------------------------------------------------------

test('recusa campo fora do contrato, nome no lugar do pseudônimo, data impossível e JSON quebrado', async () => {
  const ledger = await credenciarPadrao(new LedgerFalso());
  const tamanhoAntes = ledger.estado.size;
  await recusa(ledger, evento({ nomeReal: 'Joao da Silva' }), 'DADOS_INVALIDOS');
  await recusa(ledger, evento({ paciente: 'Joao da Silva' }), 'DADOS_INVALIDOS');
  await recusa(ledger, evento({ dataOcorrencia: '2026-02-30T10:00:00.000Z' }), 'DADOS_INVALIDOS');
  await recusa(ledger, evento({ dataOcorrencia: '2026-08-10T10:00:00Z' }), 'DADOS_INVALIDOS'); // sem milissegundos
  await recusa(ledger, evento({ motivo: 'obito' }), 'DADOS_INVALIDOS'); // motivo fora da REMOCAO
  await recusa(ledger, evento({ tipo: 'REMOCAO', motivo: null }), 'DADOS_INVALIDOS'); // REMOCAO sem motivo
  await recusa(ledger, evento({ cet: 'CET-12' }), 'DADOS_INVALIDOS'); // sigla fora do formato CET-UF
  await recusa(ledger, '{ isto não é json', 'DADOS_INVALIDOS');
  assert.equal(ledger.estado.size, tamanhoAntes); // nada foi gravado
});

// ---------------------------------------------------------------------------
// Regra 2 e governança: CET de quem assinou e credenciamento pelo SNT
// ---------------------------------------------------------------------------

test('recusa evento da CET-RJ assinado pela CET-SP e evento assinado pelo SNT', async () => {
  const ledger = await credenciarPadrao(new LedgerFalso());
  const tamanhoAntes = ledger.estado.size;
  await recusa(ledger, evento({}), 'CET_NAO_AUTORIZADA', 'CetSpMSP');
  await recusa(ledger, evento({}), 'CET_NAO_AUTORIZADA', 'SntMSP');
  assert.equal(ledger.estado.size, tamanhoAntes);
});

test('credenciamento restrito ao administrador do SNT e ciclo de vida de uma nova CET', async () => {
  const ledger = new LedgerFalso();

  // User1 do SNT (hf.Type = client) e Admin de uma CET não podem credenciar nem descredenciar
  ledger.msp = 'SntMSP';
  ledger.hfType = 'client';
  await assert.rejects(cc.CredenciarCet(ledger.ctx(), 'CetMgMSP', 'CET-MG'), /^Error: CET_NAO_AUTORIZADA:/);

  ledger.msp = 'CetRjMSP';
  ledger.hfType = 'admin';
  await assert.rejects(cc.CredenciarCet(ledger.ctx(), 'CetMgMSP', 'CET-MG'), /^Error: CET_NAO_AUTORIZADA:/);

  // Organização ainda não credenciada não grava evento
  await recusa(ledger, evento({ cet: 'CET-MG' }), 'CET_NAO_AUTORIZADA', 'CetMgMSP');

  // Admin do SNT credencia CET-MG -> passa a gravar normalmente
  const cred = await credenciar(ledger, 'CetMgMSP', 'CET-MG');
  assert.equal(cred.mspId, 'CetMgMSP');
  assert.equal(cred.sigla, 'CET-MG');
  assert.equal(cred.ativa, true);

  await registrar(ledger, evento({ idEventoOrigem: 'MG-0001', cet: 'CET-MG' }), 'CetMgMSP');
  assert.equal(ledger.ler(`PAC#${A}`).cet, 'CET-MG');

  // User1 do SNT e Admin de CET não podem descredenciar
  ledger.msp = 'SntMSP';
  ledger.hfType = 'client';
  await assert.rejects(cc.DescredenciarCet(ledger.ctx(), 'CetMgMSP'), /^Error: CET_NAO_AUTORIZADA:/);
  ledger.msp = 'CetMgMSP';
  ledger.hfType = 'admin';
  await assert.rejects(cc.DescredenciarCet(ledger.ctx(), 'CetMgMSP'), /^Error: CET_NAO_AUTORIZADA:/);

  // Admin do SNT descredencia CET-MG -> não grava nem para paciente incluído antes, mas histórico permanece
  const descred = await descredenciar(ledger, 'CetMgMSP');
  assert.equal(descred.ativa, false);
  await recusa(
    ledger,
    evento({ idEventoOrigem: 'MG-0002', tipo: 'SUSPENSAO', cet: 'CET-MG', sequencia: 2, dataOcorrencia: '2026-08-11T10:00:00.000Z' }),
    'CET_NAO_AUTORIZADA',
    'CetMgMSP'
  );
  assert.ok(ledger.ler(`PAC#${A}#MG-0001`) !== null);

  // Re-credenciar com a mesma sigla volta a permitir gravação
  await credenciar(ledger, 'CetMgMSP', 'CET-MG');
  await registrar(
    ledger,
    evento({ idEventoOrigem: 'MG-0002', tipo: 'SUSPENSAO', cet: 'CET-MG', sequencia: 2, dataOcorrencia: '2026-08-11T10:00:00.000Z' }),
    'CetMgMSP'
  );
  assert.equal(ledger.ler(`PAC#${A}`).status, 'SUSPENSO');
});

test('credenciamento valida formatos, impede SNT como CET e impede sigla duplicada ativa', async () => {
  const ledger = await credenciarPadrao(new LedgerFalso());

  ledger.msp = 'SntMSP';
  ledger.hfType = 'admin';
  await assert.rejects(cc.CredenciarCet(ledger.ctx(), 'SntMSP', 'CET-DF'), /^Error: DADOS_INVALIDOS:/);
  await assert.rejects(cc.CredenciarCet(ledger.ctx(), 'invalido', 'CET-MG'), /^Error: DADOS_INVALIDOS:/);
  await assert.rejects(cc.CredenciarCet(ledger.ctx(), 'CetMgMSP', 'MG'), /^Error: DADOS_INVALIDOS:/);
  await assert.rejects(cc.CredenciarCet(ledger.ctx(), 'CetMgMSP', 'CET-RJ'), /^Error: DADOS_INVALIDOS:/); // sigla já ativa em CetRjMSP
  await assert.rejects(cc.CredenciarCet(ledger.ctx(), 'CetRjMSP', 'CET-MG'), /^Error: DADOS_INVALIDOS:/); // org ativa com outra sigla
  await assert.rejects(cc.DescredenciarCet(ledger.ctx(), 'CetInexistenteMSP'), /^Error: DADOS_INVALIDOS:/);
  await assert.rejects(cc.DescredenciarCet(ledger.ctx(), 'invalido'), /^Error: DADOS_INVALIDOS:/);

  // Após descredenciar CetRjMSP, outra org pode assumir a sigla se necessário
  await descredenciar(ledger, 'CetRjMSP');
  await credenciar(ledger, 'CetRjNovaMSP', 'CET-RJ');
  const cets = await listarCets(ledger);
  assert.equal(cets.length, 3);
  assert.equal(cets.find((c: any) => c.mspId === 'CetRjMSP').ativa, false);
  assert.equal(cets.find((c: any) => c.mspId === 'CetRjNovaMSP').ativa, true);
  assert.equal(cets.find((c: any) => c.mspId === 'CetSpMSP').ativa, true);
});

// ---------------------------------------------------------------------------
// Regra 3: duplicata (EVENTO_DUPLICADO)
// ---------------------------------------------------------------------------

test('recusa o mesmo idEventoOrigem, mesmo que seja para outro paciente', async () => {
  const ledger = await credenciarPadrao(new LedgerFalso());
  await registrar(ledger, evento({}));
  await recusa(ledger, evento({}), 'EVENTO_DUPLICADO');
  await recusa(ledger, evento({ paciente: B }), 'EVENTO_DUPLICADO');
});

// ---------------------------------------------------------------------------
// Regras 4 a 7: integridade (TRANSICAO_INVALIDA)
// ---------------------------------------------------------------------------

test('recusa movimentar paciente que ainda não foi incluído', async () => {
  const ledger = await credenciarPadrao(new LedgerFalso());
  await recusa(ledger, evento({ tipo: 'SUSPENSAO' }), 'TRANSICAO_INVALIDA');
  await recusa(ledger, evento({ sequencia: 2 }), 'TRANSICAO_INVALIDA'); // INCLUSAO com sequencia 2
});

test('recusa transições impossíveis e qualquer evento depois da REMOCAO', async () => {
  const ledger = await credenciarPadrao(new LedgerFalso());
  await registrar(ledger, evento({}));
  // reativar quem está ATIVO
  await recusa(ledger, evento({ idEventoOrigem: 'SNT-0002', tipo: 'REATIVACAO', sequencia: 2 }), 'TRANSICAO_INVALIDA');
  // incluir de novo
  await recusa(ledger, evento({ idEventoOrigem: 'SNT-0003', sequencia: 2 }), 'TRANSICAO_INVALIDA');
  // remover e depois tentar suspender
  await registrar(ledger, evento({ idEventoOrigem: 'SNT-0004', tipo: 'REMOCAO', motivo: 'transplante', sequencia: 2 }));
  await recusa(ledger, evento({ idEventoOrigem: 'SNT-0005', tipo: 'SUSPENSAO', sequencia: 3 }), 'TRANSICAO_INVALIDA');
});

test('recusa a CET-SP movimentando paciente incluído pela CET-RJ', async () => {
  const ledger = await credenciarPadrao(new LedgerFalso());
  await registrar(ledger, evento({}));
  // Aqui a CET-SP assina um evento da própria CET-SP (passa na regra 2), mas o paciente é da CET-RJ
  await recusa(ledger, evento({ idEventoOrigem: 'SNT-0002', tipo: 'SUSPENSAO', cet: 'CET-SP', sequencia: 2 }), 'TRANSICAO_INVALIDA', 'CetSpMSP');
});

test('recusa sequência pulada e data voltando no tempo', async () => {
  const ledger = await credenciarPadrao(new LedgerFalso());
  await registrar(ledger, evento({}));
  await recusa(ledger, evento({ idEventoOrigem: 'SNT-0002', tipo: 'SUSPENSAO', sequencia: 3 }), 'TRANSICAO_INVALIDA');
  await recusa(ledger, evento({ idEventoOrigem: 'SNT-0003', tipo: 'SUSPENSAO', sequencia: 2, dataOcorrencia: '2026-08-09T10:00:00.000Z' }), 'TRANSICAO_INVALIDA');
});

// ---------------------------------------------------------------------------
// ListaNaData e LinhaDoTempo
// ---------------------------------------------------------------------------

// Cenário usado nos próximos testes:
//   A: incluído em 10/08, suspenso em 01/09, reativado em 15/09
//   B: incluído em 20/08
//   C: incluído em 25/08 (CET-SP), removido por transplante em 10/09
async function cenario(): Promise<LedgerFalso> {
  const ledger = await credenciarPadrao(new LedgerFalso());
  await registrar(ledger, evento({}));
  await registrar(ledger, evento({ idEventoOrigem: 'SNT-0002', paciente: B, dataOcorrencia: '2026-08-20T10:00:00.000Z' }));
  await registrar(ledger, evento({ idEventoOrigem: 'SNT-0003', paciente: C, cet: 'CET-SP', dataOcorrencia: '2026-08-25T10:00:00.000Z' }), 'CetSpMSP');
  await registrar(ledger, evento({ idEventoOrigem: 'SNT-0004', tipo: 'SUSPENSAO', sequencia: 2, dataOcorrencia: '2026-09-01T10:00:00.000Z' }));
  await registrar(ledger, evento({ idEventoOrigem: 'SNT-0005', paciente: C, cet: 'CET-SP', tipo: 'REMOCAO', motivo: 'transplante', sequencia: 2, dataOcorrencia: '2026-09-10T10:00:00.000Z' }), 'CetSpMSP');
  await registrar(ledger, evento({ idEventoOrigem: 'SNT-0006', tipo: 'REATIVACAO', sequencia: 3, dataOcorrencia: '2026-09-15T10:00:00.000Z' }));
  return ledger;
}

// Resume a lista em "paciente:status:posicao" para comparar fácil
function resumo(pacientes: any[]): string[] {
  const nome: Record<string, string> = { [A]: 'A', [B]: 'B', [C]: 'C' };
  return pacientes.map((p) => `${nome[p.paciente]}:${p.status}:${p.posicao}`);
}

test('ListaNaData reconstrói a lista em datas passadas, com posição por tempo de espera', async () => {
  const ledger = await cenario();

  // 26/08: os três ativos, na ordem de inclusão
  assert.deepEqual(resumo(await lista(ledger, '2026-08-26')), ['A:ATIVO:1', 'B:ATIVO:2', 'C:ATIVO:3']);
  // 05/09: A suspenso (sem posição), B e C sobem
  assert.deepEqual(resumo(await lista(ledger, '2026-09-05')), ['B:ATIVO:1', 'C:ATIVO:2', 'A:SUSPENSO:null']);
  // 12/09: C removido (sem posição), B fica sozinho em 1º
  assert.deepEqual(resumo(await lista(ledger, '2026-09-12')), ['B:ATIVO:1', 'A:SUSPENSO:null', 'C:REMOVIDO:null']);
  // 20/09: A reativado volta ao lugar dele (foi incluído antes de B)
  assert.deepEqual(resumo(await lista(ledger, '2026-09-20')), ['A:ATIVO:1', 'B:ATIVO:2', 'C:REMOVIDO:null']);
  // Antes de qualquer inclusão: lista vazia
  assert.deepEqual(await lista(ledger, '2026-08-01'), []);
});

test('ListaNaData aceita data completa, traz o motivo e recusa data vazia ou inválida', async () => {
  const ledger = await cenario();
  const l = await lista(ledger, '2026-09-10T10:00:00.000Z'); // exatamente na hora da remoção de C
  const c = l.find((p: any) => p.paciente === C);
  assert.equal(c.status, 'REMOVIDO');
  assert.equal(c.motivoRemocao, 'transplante');
  assert.equal(c.ultimoEvento, 'SNT-0005');
  assert.equal(c.dataInclusao, '2026-08-25T10:00:00.000Z');

  await assert.rejects(cc.ListaNaData(ledger.ctx(), ''), /^Error: DADOS_INVALIDOS:/);
  await assert.rejects(cc.ListaNaData(ledger.ctx(), '2026-02-30'), /^Error: DADOS_INVALIDOS:/);
});

test('LinhaDoTempo devolve os eventos até a data, com status e posição daquela data', async () => {
  const ledger = await cenario();

  const h1 = await historico(ledger, A, '2026-09-05');
  assert.equal(h1.statusNaData, 'SUSPENSO');
  assert.equal(h1.posicaoNaData, null);
  assert.equal(h1.dataInclusao, '2026-08-10T10:00:00.000Z');
  assert.deepEqual(h1.eventos.map((e: any) => e.tipo), ['INCLUSAO', 'SUSPENSAO']);
  assert.ok(h1.eventos.every((e: any) => e.txId && e.gravadoEm && e.docType === undefined));

  // Sem data (""): tudo até hoje
  const h2 = await historico(ledger, A, '');
  assert.equal(h2.statusNaData, 'ATIVO');
  assert.equal(h2.posicaoNaData, 1);
  assert.equal(h2.eventos.length, 3);

  // Removido: sem posição e com o motivo
  const h3 = await historico(ledger, C, '2026-10-01');
  assert.equal(h3.statusNaData, 'REMOVIDO');
  assert.equal(h3.motivoRemocao, 'transplante');
  assert.equal(h3.posicaoNaData, null);
});

test('LinhaDoTempo devolve null sem eventos até a data e recusa pseudônimo fora do formato', async () => {
  const ledger = await cenario();
  assert.equal(await historico(ledger, A, '2026-08-01'), null); // antes da inclusão
  assert.equal(await historico(ledger, 'd'.repeat(64), ''), null); // paciente que não existe
  await assert.rejects(cc.LinhaDoTempo(ledger.ctx(), 'Joao', ''), /^Error: DADOS_INVALIDOS:/);
});
