#!/usr/bin/env node
// ============================================================================
// Benchmark de Desempenho da Prova de Conceito (TCC 2 — Seção 6.5)
//
// Zero dependências externas (usa Node 22 nativo: fetch, crypto, fs, perf_hooks).
// Lê automaticamente IP/tokens do arquivo .env na raiz do repositório.
//
// Modos de execução (rodando a partir da raiz do repositório):
//   node testes/benchmark-desempenho.js reconstrucao-atual
//       Mede ListaNaData (com e sem filtro de órgão) e LinhaDoTempo no estado
//       atual do ledger (ideal rodar primeiro, quando há exatamente 100 eventos).
//
//   node testes/benchmark-desempenho.js gravacao [--niveis=1,5,10,20,30,50] [--duracao=20]
//       Executa a curva de gravação com N remetentes simultâneos (Seção 6.5.2),
//       medindo vazão (tx/s), latência média/p50/p95/máx, erros e tx/bloco.
//
//   node testes/benchmark-desempenho.js escala [--alvos=1000,10000] [--paralelo=20]
//       Preenche o ledger até cada alvo de eventos e mede ListaNaData e
//       LinhaDoTempo em cada patamar (Seção 6.5.3).
// ============================================================================

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { performance } = require('perf_hooks');

// Carrega .env da raiz do repositório se existir
const envPath = path.join(__dirname, '..', '.env');
const pastaResultados = path.join(__dirname, '..', 'resultados');
fs.mkdirSync(pastaResultados, { recursive: true });
if (fs.existsSync(envPath)) {
  for (const linha of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const m = linha.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) {
      process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
    }
  }
}

const API_URL = (process.env.API_URL || 'http://localhost:3000').replace(/\/$/, '');
const TOKEN_RJ = process.env.TOKEN_CET_RJ || 'token-cet-rj-secreto-dev';
const TOKEN_SP = process.env.TOKEN_CET_SP || 'token-cet-sp-secreto-dev';
const SEGREDO = process.env.SEGREDO_PSEUDONIMO || 'segredo-criptografico-snt-tcc-2026';
const ORGAOS = ['RIM', 'FIGADO', 'CORACAO', 'PULMAO', 'PANCREAS', 'CORNEA'];

// Paciente da carga de 100 eventos (Cenário 4: 4 eventos no histórico)
const PACIENTE_REF = crypto.createHmac('sha256', SEGREDO).update('PACIENTE-SIM-C4A-1').digest('hex');

function parseArgs() {
  const args = process.argv.slice(2);
  const modo = args.find((a) => !a.startsWith('--')) || 'ajuda';
  const opts = {};
  for (const a of args) {
    if (a.startsWith('--')) {
      const [k, v] = a.slice(2).split('=');
      opts[k] = v === undefined ? 'true' : v;
    }
  }
  return { modo, opts };
}

function hmac(texto) {
  return crypto.createHmac('sha256', SEGREDO).update(texto).digest('hex');
}

function percentil(ordenados, p) {
  if (ordenados.length === 0) return 0;
  const idx = Math.min(ordenados.length - 1, Math.ceil((p / 100) * ordenados.length) - 1);
  return ordenados[Math.max(0, idx)];
}

function estatisticas(valores) {
  if (valores.length === 0) {
    return { n: 0, media: 0, p50: 0, p95: 0, min: 0, max: 0 };
  }
  const ord = [...valores].sort((a, b) => a - b);
  const soma = ord.reduce((acc, v) => acc + v, 0);
  return {
    n: ord.length,
    media: Number((soma / ord.length).toFixed(1)),
    p50: Number(percentil(ord, 50).toFixed(1)),
    p95: Number(percentil(ord, 95).toFixed(1)),
    min: Number(ord[0].toFixed(1)),
    max: Number(ord[ord.length - 1].toFixed(1)),
  };
}

async function alturaDoCanal() {
  try {
    const res = await fetch(`${API_URL}/fabric/canal`);
    if (!res.ok) return null;
    const json = await res.json();
    return Number(json.height);
  } catch {
    return null;
  }
}

async function contarEventosAtuais() {
  // Conta pacientes na lista geral em data futura para estimar ou usa /lista
  const res = await fetch(`${API_URL}/lista?data=2099-12-31`);
  if (!res.ok) return null;
  const json = await res.json();
  return Number(json.totalPacientes ?? (json.pacientes ? json.pacientes.length : 0));
}

async function enviarInclusao(tag, seqGlobal) {
  const ehRj = seqGlobal % 2 === 0;
  const cet = ehRj ? 'CET-RJ' : 'CET-SP';
  const token = ehRj ? TOKEN_RJ : TOKEN_SP;
  const orgao = ORGAOS[seqGlobal % ORGAOS.length];
  const idEventoOrigem = `BENCH-${tag}-${seqGlobal}`;
  const paciente = hmac(`PAC-${tag}-${seqGlobal}`);

  // Data dentro da janela 2026-11-20..2026-11-28 para aparecer em consultas ate 2026-11-30
  const baseMs = Date.parse('2026-11-20T00:00:00.000Z');
  const dataOcorrencia = new Date(baseMs + seqGlobal * 1000).toISOString();

  const payload = {
    idEventoOrigem,
    paciente,
    tipo: 'INCLUSAO',
    cet,
    orgao,
    dataOcorrencia,
    sequencia: 1,
  };

  const t0 = performance.now();
  try {
    const res = await fetch(`${API_URL}/eventos`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });
    await res.text();
    const ms = performance.now() - t0;
    return { status: res.status, ms };
  } catch (err) {
    const ms = performance.now() - t0;
    return { status: 0, ms, erro: err.message };
  }
}

async function medirConsulta(nome, url, repeticoes = 20) {
  const tempos = [];
  const erros = {};
  const amostrasErros = {};
  let ultimoTotal = null;

  // 2 aquecimentos (nao entram na estatistica)
  for (let i = 0; i < 2; i++) {
    try {
      const r = await fetch(url);
      await r.text();
    } catch {}
  }

  for (let i = 0; i < repeticoes; i++) {
    const t0 = performance.now();
    try {
      const res = await fetch(url);
      const txt = await res.text();
      const ms = performance.now() - t0;
      if (res.ok) {
        tempos.push(ms);
        if (i === 0) {
          try {
            const j = JSON.parse(txt);
            ultimoTotal = j.totalPacientes ?? (Array.isArray(j.eventos) ? j.eventos.length : null);
          } catch {}
        }
      } else {
        erros[res.status] = (erros[res.status] || 0) + 1;
        if (!amostrasErros[res.status]) amostrasErros[res.status] = txt.slice(0, 400);
      }
    } catch (err) {
      erros['ERR'] = (erros['ERR'] || 0) + 1;
      if (!amostrasErros['ERR']) amostrasErros['ERR'] = err.message;
    }
  }

  const st = estatisticas(tempos);
  console.log(
    `  ${nome.padEnd(32)} | ok=${String(st.n).padStart(2)}/${repeticoes} | media=${String(st.media).padStart(7)} ms | p50=${String(st.p50).padStart(7)} ms | p95=${String(st.p95).padStart(7)} ms | max=${String(st.max).padStart(7)} ms | itens=${ultimoTotal ?? '-'}${Object.keys(erros).length ? ` | erros=${JSON.stringify(erros)}` : ''}`
  );
  for (const [cod, msg] of Object.entries(amostrasErros)) {
    console.log(`    -> amostra erro ${cod}: ${msg}`);
  }
  return { nome, url, ...st, totalItens: ultimoTotal, erros, amostrasErros };
}

async function rodarReconstrucao(rotulo, repeticoes = 20) {
  const altura = await alturaDoCanal();
  console.log(`\n=== Reconstrucao (${rotulo}) | altura do canal: ${altura ?? 'n/d'} ===`);
  const dataConsulta = '2026-11-30';
  const r1 = await medirConsulta('ListaNaData (todos orgaos)', `${API_URL}/lista?data=${dataConsulta}`, repeticoes);
  const r2 = await medirConsulta('ListaNaData (orgao=RIM)', `${API_URL}/lista?data=${dataConsulta}&orgao=RIM`, repeticoes);
  const r3 = await medirConsulta('LinhaDoTempo (PAC-C4A-1)', `${API_URL}/pacientes/${PACIENTE_REF}/historico?data=${dataConsulta}`, repeticoes);
  return { rotulo, altura, resultados: [r1, r2, r3] };
}

async function rodarGravacao(niveis, duracaoSeg) {
  console.log('=========================================================================');
  console.log(`  BENCHMARK 1: GRAVACAO COM VARIOS REMETENTES (${niveis.join(', ')})`);
  console.log(`  API: ${API_URL} | Duracao por nivel: ${duracaoSeg}s`);
  console.log('=========================================================================');
  console.log('Dica: na hyperledgefabricserver, monitore CPU/RAM com:');
  console.log('  while true; do date -Iseconds; docker stats --no-stream --format "{{.Name}}\t{{.CPUPerc}}\t{{.MemUsage}}"; sleep 5; done\n');

  const tagBase = `G${Date.now().toString().slice(-5)}`;
  let seqGlobal = 1;
  const resumo = [];

  for (const n of niveis) {
    const alturaAntes = await alturaDoCanal();
    const fim = Date.now() + duracaoSeg * 1000;
    const latenciasOk = [];
    const erros = {};
    let totalEnviadas = 0;

    const inicioReal = performance.now();

    const workers = Array.from({ length: n }, async () => {
      let executouUma = false;
      while (!executouUma || Date.now() < fim) {
        executouUma = true;
        const seq = seqGlobal++;
        totalEnviadas++;
        const r = await enviarInclusao(tagBase, seq);
        if (r.status === 201) {
          latenciasOk.push(r.ms);
        } else {
          erros[r.status] = (erros[r.status] || 0) + 1;
        }
      }
    });

    await Promise.all(workers);
    const tempoTotalS = (performance.now() - inicioReal) / 1000;

    // Aguarda 2.5s para o ultimo bloco fechar completamente antes de ler a altura
    await new Promise((r) => setTimeout(r, 2500));
    const alturaDepois = await alturaDoCanal();

    const st = estatisticas(latenciasOk);
    const ok = latenciasOk.length;
    const totalErros = totalEnviadas - ok;
    const vazao = Number((ok / tempoTotalS).toFixed(2));
    const blocos = alturaAntes !== null && alturaDepois !== null ? alturaDepois - alturaAntes : null;
    const txPorBloco = blocos && blocos > 0 ? Number((ok / blocos).toFixed(2)) : null;

    const linha = {
      remetentes: n,
      duracaoS: Number(tempoTotalS.toFixed(2)),
      enviadas: totalEnviadas,
      gravadas: ok,
      erros: totalErros,
      detalhesErros: erros,
      vazaoTxS: vazao,
      latMediaMs: st.media,
      latP50Ms: st.p50,
      latP95Ms: st.p95,
      latMaxMs: st.max,
      blocosCriados: blocos,
      txPorBloco,
    };
    resumo.push(linha);

    console.log(
      `[N=${String(n).padStart(2)}] ok=${String(ok).padStart(4)}/${String(totalEnviadas).padStart(4)} | erros=${String(totalErros).padStart(2)} | vazao=${String(vazao).padStart(6)} tx/s | media=${String(st.media).padStart(7)} ms | p95=${String(st.p95).padStart(7)} ms | blocos=${blocos ?? '-'} | tx/bloco=${txPorBloco ?? '-'}`
    );
  }

  const arquivo = path.join(pastaResultados, 'benchmark-gravacao.json');
  fs.writeFileSync(arquivo, JSON.stringify({ executadoEm: new Date().toISOString(), resumo }, null, 2));
  console.log(`\nResultado salvo em: ${arquivo}`);
}

async function preencherEventos(quantidade, paralelo, tag) {
  if (quantidade <= 0) return;
  console.log(`\n--> Inserindo ${quantidade} eventos (paralelo=${paralelo})...`);
  let seq = 1;
  let ok = 0;
  let falhas = 0;
  const inicio = performance.now();

  const workers = Array.from({ length: paralelo }, async () => {
    while (true) {
      const atual = seq++;
      if (atual > quantidade) break;
      const r = await enviarInclusao(tag, atual);
      if (r.status === 201) {
        ok++;
      } else {
        falhas++;
      }
      const total = ok + falhas;
      if (total % 500 === 0 || total === quantidade) {
        const s = ((performance.now() - inicio) / 1000).toFixed(1);
        const taxa = (ok / Math.max(0.1, (performance.now() - inicio) / 1000)).toFixed(1);
        console.log(`    progresso: ${total}/${quantidade} (ok=${ok}, falhas=${falhas}) em ${s}s (${taxa} tx/s)`);
      }
    }
  });

  await Promise.all(workers);
  await new Promise((r) => setTimeout(r, 2500));
  return { ok, falhas, segundos: Number(((performance.now() - inicio) / 1000).toFixed(2)) };
}

async function rodarEscala(alvos, paralelo, repeticoes) {
  console.log('=========================================================================');
  console.log(`  BENCHMARK 2: RECONSTRUCAO DA LISTA POR VOLUME (${alvos.join(', ')} eventos)`);
  console.log(`  API: ${API_URL} | Paralelo na carga: ${paralelo} | Repeticoes/consulta: ${repeticoes}`);
  console.log('=========================================================================');

  // Estima quantos eventos de inclusao/movimentacao ja existem pela altura do canal ou contagem inicial
  // Assumimos que o ledger comeca com 100 eventos da carga do simulador (se altura <= 115)
  const alturaInicial = await alturaDoCanal();
  let eventosEstimados = Number(process.env.EVENTOS_INICIAIS || 100);
  console.log(`Altura inicial do canal: ${alturaInicial ?? 'n/d'} | Eventos iniciais considerados: ${eventosEstimados}`);

  const medicoes = [];
  medicoes.push(await rodarReconstrucao(`${eventosEstimados} eventos (atual)`, repeticoes));

  for (const alvo of alvos) {
    const faltam = alvo - eventosEstimados;
    if (faltam > 0) {
      const tag = `ESC${alvo}-${Date.now().toString().slice(-4)}`;
      const carga = await preencherEventos(faltam, paralelo, tag);
      eventosEstimados += carga.ok;
    }
    medicoes.push(await rodarReconstrucao(`~${eventosEstimados} eventos (alvo ${alvo})`, repeticoes));
  }

  const arquivo = path.join(pastaResultados, 'benchmark-reconstrucao.json');
  fs.writeFileSync(arquivo, JSON.stringify({ executadoEm: new Date().toISOString(), medicoes }, null, 2));
  console.log(`\nResultado salvo em: ${arquivo}`);
}

async function main() {
  const { modo, opts } = parseArgs();

  // Confere se a API esta acessivel
  try {
    const h = await fetch(`${API_URL}/health`);
    const j = await h.json();
    console.log(`[API] ${API_URL} -> ${j.status} (${j.modo})`);
  } catch (err) {
    console.error(`[ERRO] Nao foi possivel conectar em ${API_URL}/health: ${err.message}`);
    process.exit(1);
  }

  if (modo === 'reconstrucao-atual') {
    const reps = Number(opts.repeticoes || 20);
    const res = await rodarReconstrucao('estado atual', reps);
    const arquivo = path.join(pastaResultados, 'benchmark-reconstrucao-100.json');
    fs.writeFileSync(arquivo, JSON.stringify({ executadoEm: new Date().toISOString(), ...res }, null, 2));
    console.log(`\nResultado salvo em: ${arquivo}`);
    return;
  }

  if (modo === 'gravacao') {
    const niveis = (opts.niveis || '1,5,10,20,30,50').split(',').map(Number).filter((n) => n > 0);
    const duracao = Number(opts.duracao || 20);
    await rodarGravacao(niveis, duracao);
    return;
  }

  if (modo === 'escala') {
    const alvos = (opts.alvos || '1000,10000').split(',').map(Number).filter((n) => n > 0);
    const paralelo = Number(opts.paralelo || 20);
    const reps = Number(opts.repeticoes || 15);
    await rodarEscala(alvos, paralelo, reps);
    return;
  }

  console.log(`
Uso:
  node benchmark-desempenho.js reconstrucao-atual [--repeticoes=20]
  node benchmark-desempenho.js gravacao [--niveis=1,5,10,20,30,50] [--duracao=20]
  node benchmark-desempenho.js escala [--alvos=1000,10000] [--paralelo=20] [--repeticoes=15]
`);
}

main().catch((err) => {
  console.error('[ERRO FATAL]', err);
  process.exit(1);
});
