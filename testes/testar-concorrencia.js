// Script para teste de concorrencia e envio em paralelo (TCC 2)
// Simula 4 operadores (2 da CET-RJ e 2 da CET-SP) inserindo ao mesmo tempo via Promise.all.

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

// Carrega .env da raiz do repositório se existir (sem depender de pacotes externos)
const envPath = path.join(__dirname, '..', '.env');
if (fs.existsSync(envPath)) {
  for (const linha of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const m = linha.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) {
      process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
    }
  }
}

const BASE_URL = process.env.API_URL || 'http://localhost:3000';
const TOKEN_RJ = process.env.TOKEN_CET_RJ || 'token-cet-rj-secreto-dev';
const TOKEN_SP = process.env.TOKEN_CET_SP || 'token-cet-sp-secreto-dev';
const SEGREDO = process.env.SEGREDO_PSEUDONIMO || 'segredo-criptografico-snt-tcc-2026';

function calcularHMAC(identificador) {
  return crypto.createHmac('sha256', SEGREDO).update(identificador).digest('hex');
}

async function enviarEvento(operador, cet, token, cpfOuId) {
  const inicio = Date.now();
  const pseudonimo = calcularHMAC(cpfOuId);
  const idLimpo = operador.replace(/[^A-Za-z0-9]/g, '-');
  const idEvento = `SNT-CONC-${idLimpo}-${Math.floor(Math.random() * 1000000)}`;

  const payload = {
    idEventoOrigem: idEvento,
    paciente: pseudonimo,
    tipo: 'INCLUSAO',
    cet: cet,
    orgao: 'RIM',
    dataOcorrencia: new Date().toISOString(),
    sequencia: 1
  };

  try {
    const res = await fetch(`${BASE_URL}/eventos`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      },
      body: JSON.stringify(payload)
    });

    const tempoMs = Date.now() - inicio;
    const data = await res.json();

    return {
      operador,
      cet,
      cpfOuId,
      status: res.status,
      tempoMs,
      txId: data.txId || null,
      erro: data.mensagem || (data.detalhes ? data.detalhes.join('; ') : data.erro) || null
    };
  } catch (err) {
    return {
      operador,
      cet,
      cpfOuId,
      status: 500,
      tempoMs: Date.now() - inicio,
      erro: err.message
    };
  }
}

async function executarTeste() {
  console.log('================================================================');
  console.log('   TESTE DE CONCORRENCIA: 4 OPERADORES ENVIANDO EM PARALELO');
  console.log('================================================================\n');

  console.log('--- CENARIO 1: 4 Pacientes Diferentes ao mesmo tempo ---');
  console.log('Disparando 4 requisicoes simultaneas via Promise.all...\n');

  const inicioT1 = Date.now();
  const promessas1 = [
    enviarEvento('Op 1 (RJ)', 'CET-RJ', TOKEN_RJ, '111.111.111-11'),
    enviarEvento('Op 2 (RJ)', 'CET-RJ', TOKEN_RJ, '222.222.222-22'),
    enviarEvento('Op 3 (SP)', 'CET-SP', TOKEN_SP, '333.333.333-33'),
    enviarEvento('Op 4 (SP)', 'CET-SP', TOKEN_SP, '444.444.444-44'),
  ];

  const resultados1 = await Promise.all(promessas1);
  const totalMs1 = Date.now() - inicioT1;

  resultados1.forEach(r => {
    const tagStatus = r.status === 201 ? '[201 OK]' : `[${r.status} FALHA]`;
    console.log(`  ${tagStatus} ${r.operador} (${r.cet}) | CPF: ${r.cpfOuId} | Tempo: ${r.tempoMs}ms`);
    if (r.txId) console.log(`      -> TxId: ${r.txId}`);
    if (r.erro) console.log(`      -> Erro: ${r.erro}`);
  });
  console.log(`\nTempo total do lote paralelo: ${totalMs1}ms\n`);

  console.log('--- CENARIO 2: Corrida Crítica (CET-RJ e CET-SP tentando incluir o MESMO paciente ao mesmo tempo) ---');
  console.log('Disparando corrida com CPF: 999.888.777-00...\n');

  const mesmoCpf = '999.888.777-00';
  const promessas2 = [
    enviarEvento('Op 1 (RJ)', 'CET-RJ', TOKEN_RJ, mesmoCpf),
    enviarEvento('Op 3 (SP)', 'CET-SP', TOKEN_SP, mesmoCpf),
  ];

  const resultados2 = await Promise.all(promessas2);
  resultados2.forEach(r => {
    const tagStatus = r.status === 201 ? '[201 GANHOU]' : `[${r.status} BLOQUEADO]`;
    console.log(`  ${tagStatus} ${r.operador} (${r.cet}) | Status: ${r.status} | Tempo: ${r.tempoMs}ms`);
    if (r.txId) console.log(`      -> Gravado na blockchain com TxId: ${r.txId}`);
    if (r.erro) console.log(`      -> Rejeitado pelo contrato: ${r.erro}`);
  });

  console.log('\n================================================================');
  console.log('Teste concluido com sucesso!');
  console.log('================================================================\n');
}

executarTeste();
