import dotenv from 'dotenv';
import path from 'path';
import { gerar100EventosCoerentes, EventoSimulado } from './cenarios';
import { enviarEventoParaApi, ConfigCliente } from './cliente';

dotenv.config({ path: path.resolve(__dirname, '../.env') });

const config: ConfigCliente & { segredo: string; intervaloMs: number } = {
  apiUrl: process.env.API_URL || 'http://localhost:3000',
  tokenCetRj: process.env.TOKEN_CET_RJ || 'token-cet-rj-secreto-dev',
  tokenCetSp: process.env.TOKEN_CET_SP || 'token-cet-sp-secreto-dev',
  segredo: process.env.SEGREDO_PSEUDONIMO || 'segredo-criptografico-snt-tcc-2026',
  intervaloMs: Number(process.env.INTERVALO_MS) || 50,
  maxTentativas: 3,
};

async function executarSimulacao() {
  console.log('--- Simulador SNT: Ingestao de Movimentacoes ---');
  console.log(`Endpoint: ${config.apiUrl}`);
  console.log(`Intervalo: ${config.intervaloMs}ms\n`);

  const eventos = gerar100EventosCoerentes(config.segredo);
  console.log(`[OK] 100 eventos gerados e ordenados cronologicamente.\n`);

  const contadores: Record<string, number> = {
    INCLUSAO: 0,
    SUSPENSAO: 0,
    REATIVACAO: 0,
    MUDANCA_POSICAO: 0,
    REMOCAO: 0,
  };

  let enviadosComSucesso = 0;
  let falhas = 0;
  const inicioTempo = Date.now();

  for (let i = 0; i < eventos.length; i++) {
    const evento = eventos[i];
    const indiceFormatado = String(i + 1).padStart(3, ' ');
    contadores[evento.tipo]++;

    let extraInfo = '';
    if (evento.tipo === 'INCLUSAO' || evento.tipo === 'MUDANCA_POSICAO') {
      extraInfo = `(Pos: ${evento.posicao})`;
    } else if (evento.tipo === 'REMOCAO') {
      extraInfo = `(Motivo: ${evento.motivo})`;
    }

    process.stdout.write(
      `[${indiceFormatado}/100] ${evento.idEventoOrigem} | ${evento.cet} | ${evento.tipo.padEnd(15, ' ')} ${extraInfo.padEnd(20, ' ')} -> `
    );

    const resultado = await enviarEventoParaApi(evento, config);

    if (resultado.sucesso) {
      enviadosComSucesso++;
      if (resultado.duplicado) {
        console.log(`DUPLICADO (HTTP 409 - Idempotente)`);
      } else {
        const txAbrev = resultado.txId ? resultado.txId.substring(0, 16) + '...' : 'OK';
        console.log(`GRAVADO (${txAbrev})`);
      }
    } else {
      falhas++;
      console.log(`FALHA: ${resultado.erro}`);
    }

    if (config.intervaloMs > 0 && i < eventos.length - 1) {
      await new Promise((r) => setTimeout(r, config.intervaloMs));
    }
  }

  const tempoTotalSegundos = ((Date.now() - inicioTempo) / 1000).toFixed(2);

  console.log('\n--- Teste de Idempotencia ---');
  console.log('Reenviando evento SNT-EVT-0001...');
  const testeReenvio = await enviarEventoParaApi(eventos[0], config);
  if (testeReenvio.sucesso && testeReenvio.duplicado) {
    console.log('[OK] Evento duplicado detectado e recusado (HTTP 409).');
  } else {
    console.log('[AVISO] Resposta inesperada no teste de duplicata:', testeReenvio);
  }

  console.log('\n--- Resumo da Execucao ---');
  console.log(`Tempo total: ${tempoTotalSegundos}s`);
  console.log(`Eventos enviados: ${eventos.length}`);
  console.log(`Gravados: ${enviadosComSucesso}`);
  console.log(`Falhas: ${falhas}`);
  console.log('Distribuicao por tipo:');
  console.log(`  - Inclusao:         ${contadores.INCLUSAO}`);
  console.log(`  - Mudanca posicao:  ${contadores.MUDANCA_POSICAO}`);
  console.log(`  - Suspensao:        ${contadores.SUSPENSAO}`);
  console.log(`  - Reativacao:       ${contadores.REATIVACAO}`);
  console.log(`  - Remocao:          ${contadores.REMOCAO}\n`);
}

executarSimulacao().catch((err) => {
  console.error('Erro fatal na execucao da simulacao:', err);
  process.exit(1);
});
