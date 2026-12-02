/**
 * Portal de Transparência e Auditoria da Fila de Transplantes (SNT)
 * Camada de Event Sourcing & Hyperledger Fabric 2.5 LTS
 * TCC 2 — UFCIRJ - Campus Nova Friburgo
 * Autores: Kevin Perrout & Vinicius Maçulo
 * Versão: 1.2 (Posição Derivada por Tempo de Espera & Fallback HMAC Puro)
 */

// Define URL base da API
const API_URL = (window.location.port === '3000')
  ? window.location.origin
  : 'http://localhost:3000';

// Exemplos pré-configurados do Simulador (Cenários v1.2 da Seção 4.4 do TCC)
const EXEMPLOS_SIMULACAO = {
  C1_1: {
    pseudonimo: 'ddf53d50fbf26bc8584d5075b6ae9ec12093d0e6f43462f17eb82fd8511dc9ec',
    dataSugerida: '2026-10-01',
    descricao: 'Cenário 1: Inclusão simples ativa (PACIENTE-SIM-C1-1)'
  },
  C2_1: {
    pseudonimo: '54c370ada040f4f1a983623cd7dc2a93d5fab4367d5ee9a69ae0eb49c75132ff',
    dataSugerida: '2026-10-15',
    descricao: 'Cenário 2: Suspensão e Reativação clínica (PACIENTE-SIM-C2-1)'
  },
  C3A_1: {
    pseudonimo: 'f94bc29e2d0c258d13f51280204c27b3a4be6f7393bfaa265921f6290be81a83',
    dataSugerida: '2026-11-01',
    descricao: 'Cenário 3: Acompanhamento prolongado com reavaliações (PACIENTE-SIM-C3A-1)'
  },
  C4A_1: {
    pseudonimo: '104f3929e8b7fbc4c56a1e9747c0323444a85f92b41c035852a967dedaaa3b8b',
    dataSugerida: '2026-11-18',
    descricao: 'Cenário 4: Remoção definitiva por transplante (PACIENTE-SIM-C4A-1)'
  }
};

// Fica true quando a API está ligada à rede Fabric real. Só nesse caso existem
// blocos e transações de verdade para o botão "Ver na blockchain" mostrar.
let modoFabricReal = false;
let statusApiPronto = Promise.resolve();

// Datas únicas (YYYY-MM-DD) das movimentações do paciente consultado na Aba 1,
// usadas pelos botões < e > para avançar e retroceder entre eventos.
let navegacaoPaciente = {
  pseudonimo: null,
  datas: []
};

// Endereço da rota da API que mostra a transação como o peer do SNT guardou
function linkDaTransacao(txId) {
  return `${API_URL}/fabric/transacoes/${txId}`;
}

// O txId do Fabric é um SHA-256 em hexadecimal (64 caracteres)
function txIdValido(txId) {
  return typeof txId === 'string' && /^[0-9a-f]{64}$/.test(txId);
}

// ============================================================================
// Inicialização
// ============================================================================
document.addEventListener('DOMContentLoaded', () => {
  statusApiPronto = verificarStatusApi();
  carregarCetsDisponiveis();
});

// Preenche o filtro de CETs dinamicamente a partir das CETs credenciadas (GET /cets)
async function carregarCetsDisponiveis() {
  const selectCet = document.getElementById('select-filtro-cet');
  if (!selectCet) return;

  try {
    const res = await fetch(`${API_URL}/cets`);
    if (!res.ok) return;
    const dados = await res.json();
    const lista = Array.isArray(dados?.cets) ? dados.cets : [];
    const valorAtual = selectCet.value;

    selectCet.innerHTML = '';
    const optTodas = document.createElement('option');
    optTodas.value = '';
    optTodas.textContent = 'Todas as CETs';
    selectCet.appendChild(optTodas);

    const siglas = [...new Set(lista.map((c) => c.sigla).filter(Boolean))].sort();
    for (const sigla of siglas) {
      const opt = document.createElement('option');
      opt.value = sigla;
      opt.textContent = sigla;
      selectCet.appendChild(opt);
    }

    if (valorAtual && siglas.includes(valorAtual)) {
      selectCet.value = valorAtual;
    }
  } catch {
    // Se a API ainda estiver offline no carregamento, mantém "Todas as CETs"
  }
}

// Verifica a conexão com a API e o modo de execução
async function verificarStatusApi() {
  const statusContainer = document.getElementById('node-status');
  const statusDot = statusContainer.querySelector('.status-dot');
  const statusText = document.getElementById('node-status-text');

  try {
    const res = await fetch(`${API_URL}/health`);
    if (res.ok) {
      const dados = await res.json();
      statusDot.className = 'status-dot online';
      modoFabricReal = dados.modo === 'FABRIC' || dados.modo === 'FABRIC_REAL';
      const modoDesc = (dados.modo === 'CHAINCODE_FALSO_MEMORIA' || dados.modo === 'CHAINCODE_TESTES_MEMORIA')
        ? 'API Online (Modo Simulação)'
        : 'API Online (Fabric)';
      statusText.textContent = modoDesc;
    } else {
      throw new Error(`HTTP ${res.status}`);
    }
  } catch (err) {
    marcarApiOffline();
  }
}

// Atualiza o indicador visual no topo quando o serviço cai
function marcarApiOffline() {
  const statusContainer = document.getElementById('node-status');
  if (!statusContainer) return;
  const statusDot = statusContainer.querySelector('.status-dot');
  const statusText = document.getElementById('node-status-text');
  if (statusDot) statusDot.className = 'status-dot offline';
  if (statusText) statusText.textContent = 'Serviço Indisponível';
}

// Transforma erros técnicos de rede em mensagens claras e amigáveis para o usuário
function tratarMensagemErro(err) {
  if (!err) return 'Ocorreu um erro inesperado ao carregar as informações.';
  const texto = String(err.message || err);
  if (/failed to fetch|networkerror|load failed|net::err/i.test(texto)) {
    marcarApiOffline();
    return 'Serviço temporariamente indisponível. Não foi possível consultar as informações no momento. Por favor, tente novamente em instantes.';
  }
  return texto;
}


// ============================================================================
// Navegação por Abas
// ============================================================================
function trocarAba(nomeAba) {
  document.querySelectorAll('.tab-button').forEach(btn => btn.classList.remove('active'));
  const btnAtivo = document.getElementById(`tab-btn-${nomeAba}`);
  if (btnAtivo) btnAtivo.classList.add('active');

  document.querySelectorAll('.view-panel').forEach(panel => panel.classList.remove('active'));
  const painelAtivo = document.getElementById(`aba-${nomeAba}`);
  if (painelAtivo) painelAtivo.classList.add('active');
}

// ============================================================================
// Aba 1: Consulta Individual (Wireframe da Figura 3 do TCC)
// ============================================================================
function preencherExemplo(chave) {
  const ex = EXEMPLOS_SIMULACAO[chave];
  if (!ex) return;

  document.getElementById('input-pseudonimo').value = ex.pseudonimo;
  document.getElementById('input-data-limite').value = ex.dataSugerida;
  consultarPaciente();
}

// Disparado pelo formulário de busca do topo: abre o paciente na sua movimentação mais recente
function iniciarConsultaPaciente(event) {
  if (event) event.preventDefault();
  const inputData = document.getElementById('input-data-limite');
  if (inputData) inputData.value = '';
  consultarPaciente();
}

// Disparado automaticamente quando o usuário troca a data no calendário dentro do resultado
function aoMudarDataCorte() {
  const inputData = document.getElementById('input-data-limite');
  if (!inputData || !inputData.value) return;
  consultarPaciente();
}

const SEGREDO_HMAC_PADRAO = 'segredo-criptografico-snt-tcc-2026';

// Calcula o HMAC-SHA256 no próprio navegador (Web Crypto API + Fallback)
async function calcularHmacNavegador(id, segredo = SEGREDO_HMAC_PADRAO) {
  let hashHex = '';
  if (window.crypto && window.crypto.subtle && typeof window.crypto.subtle.importKey === 'function') {
    try {
      const encoder = new TextEncoder();
      const keyData = encoder.encode(segredo);
      const messageData = encoder.encode(id);
      const cryptoKey = await window.crypto.subtle.importKey(
        'raw',
        keyData,
        { name: 'HMAC', hash: 'SHA-256' },
        false,
        ['sign']
      );
      const signature = await window.crypto.subtle.sign('HMAC', cryptoKey, messageData);
      const hashArray = Array.from(new Uint8Array(signature));
      hashHex = hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
    } catch (err) {
      console.warn('Falha no Web Crypto API, usando fallback:', err);
    }
  }

  if (!hashHex && typeof window.calcularHmacSha256Puro === 'function') {
    hashHex = window.calcularHmacSha256Puro(segredo, id);
  }

  return hashHex;
}

function extrairDatasMovimentacao(eventos) {
  if (!Array.isArray(eventos)) return [];
  const unicas = new Set();
  for (const evt of eventos) {
    if (evt && typeof evt.dataOcorrencia === 'string' && evt.dataOcorrencia.length >= 10) {
      unicas.add(evt.dataOcorrencia.slice(0, 10));
    }
  }
  return Array.from(unicas).sort();
}

function obterDatasAdjacentes(dataAtual, datas) {
  if (!Array.isArray(datas) || datas.length === 0) {
    return { anterior: null, proxima: null, indiceAtual: -1, total: 0 };
  }
  const total = datas.length;
  if (!dataAtual) {
    return {
      anterior: total > 1 ? datas[total - 2] : null,
      proxima: null,
      indiceAtual: total - 1,
      total
    };
  }
  // Encontra o último evento ocorrido até dataAtual (inclusive)
  let indiceAtual = -1;
  for (let i = 0; i < total; i++) {
    if (datas[i] <= dataAtual) {
      indiceAtual = i;
    }
  }
  const anterior = indiceAtual > 0 ? datas[indiceAtual - 1] : null;
  const proxima = indiceAtual < total - 1 ? datas[indiceAtual + 1] : null;
  return { anterior, proxima, indiceAtual, total };
}

function atualizarBotoesNavegacaoData() {
  const btnAnt = document.getElementById('btn-data-anterior');
  const btnProx = document.getElementById('btn-data-proxima');
  const inputData = document.getElementById('input-data-limite');
  const legenda = document.getElementById('res-passo-movimentacao');
  if (!btnAnt || !btnProx || !inputData) return;

  const { anterior, proxima, indiceAtual, total } = obterDatasAdjacentes(
    inputData.value,
    navegacaoPaciente.datas
  );

  btnAnt.disabled = !anterior;
  btnAnt.title = anterior
    ? `Movimentação anterior (${indiceAtual} de ${total}): ${formatarDataSimples(anterior)}`
    : 'Já está na primeira movimentação do paciente';

  btnProx.disabled = !proxima;
  btnProx.title = proxima
    ? `Próxima movimentação (${indiceAtual + 2} de ${total}): ${formatarDataSimples(proxima)}`
    : 'Já está na última movimentação do paciente';

  inputData.min = total > 0 ? navegacaoPaciente.datas[0] : '';

  if (legenda) {
    if (total > 0 && indiceAtual >= 0) {
      legenda.textContent = `Movimentação ${indiceAtual + 1} de ${total} — use ‹ e › para navegar`;
    } else if (total > 0) {
      legenda.textContent = `Data anterior à 1ª movimentação (${formatarDataSimples(navegacaoPaciente.datas[0])})`;
    } else {
      legenda.textContent = '';
    }
  }
}

function navegarDataMovimentacao(direcao) {
  const inputData = document.getElementById('input-data-limite');
  if (!inputData) return;

  const { anterior, proxima } = obterDatasAdjacentes(inputData.value, navegacaoPaciente.datas);
  const destino = direcao < 0 ? anterior : proxima;
  if (!destino) return;

  inputData.value = destino;
  consultarPaciente();
}

async function consultarPaciente(event) {
  if (event) event.preventDefault();

  const entrada = document.getElementById('input-pseudonimo').value.trim();
  const dataLimite = document.getElementById('input-data-limite').value;

  if (!entrada) {
    mostrarErroIndividual('Por favor, informe o RGCT, identificador ou pseudônimo do paciente.');
    return;
  }

  // UI States
  document.getElementById('loading-individual').classList.remove('hidden');
  document.getElementById('resultado-individual').classList.add('hidden');
  document.getElementById('erro-individual').classList.add('hidden');

  try {
    // Espera saber o modo da API (memória ou Fabric real) para decidir se mostra os botões
    await statusApiPronto;

    // Se o usuário digitou um identificador real / RGCT (não é hash de 64 hex),
    // calcula o pseudônimo criptográfico HMAC localmente no navegador (LGPD)
    let pseudonimo = entrada;
    if (!/^[0-9a-fA-F]{64}$/.test(entrada)) {
      pseudonimo = await calcularHmacNavegador(entrada);
      if (!pseudonimo) {
        throw new Error('Não foi possível calcular o pseudônimo criptográfico para este identificador.');
      }
    }

    const urlBase = `${API_URL}/pacientes/${encodeURIComponent(pseudonimo)}/historico`;
    const url = dataLimite ? `${urlBase}?data=${encodeURIComponent(dataLimite)}` : urlBase;
    const precisaHistoricoCompleto = Boolean(dataLimite) && navegacaoPaciente.pseudonimo !== pseudonimo;

    const [res, resCompleto] = await Promise.all([
      fetch(url),
      precisaHistoricoCompleto ? fetch(urlBase).catch(() => null) : Promise.resolve(null)
    ]);

    const dados = await res.json().catch(() => ({}));

    if (precisaHistoricoCompleto && resCompleto && resCompleto.ok) {
      const dadosCompletos = await resCompleto.json().catch(() => ({}));
      navegacaoPaciente = {
        pseudonimo,
        datas: extrairDatasMovimentacao(dadosCompletos.eventos)
      };
    } else if (!dataLimite && res.ok) {
      navegacaoPaciente = {
        pseudonimo,
        datas: extrairDatasMovimentacao(dados.eventos)
      };
    } else if (navegacaoPaciente.pseudonimo !== pseudonimo) {
      navegacaoPaciente = { pseudonimo, datas: [] };
    }

    // Se a busca veio sem data de corte, preenche o seletor com a data da última movimentação do paciente
    const inputData = document.getElementById('input-data-limite');
    if (inputData && !dataLimite && navegacaoPaciente.datas.length > 0) {
      inputData.value = navegacaoPaciente.datas[navegacaoPaciente.datas.length - 1];
    }
    atualizarBotoesNavegacaoData();

    if (!res.ok) {
      if (res.status === 404) {
        throw new Error('Paciente não encontrado. Nenhum registro localizado para este identificador até a data informada.');
      }
      throw new Error(dados.mensagem || dados.erro || `Erro HTTP ${res.status}`);
    }

    renderizarHistoricoIndividual(dados, dataLimite);
  } catch (err) {
    mostrarErroIndividual(tratarMensagemErro(err));
  } finally {
    document.getElementById('loading-individual').classList.add('hidden');
  }
}

function renderizarHistoricoIndividual(dados, dataLimite) {
  const statusBadge = document.getElementById('res-status-badge');
  const posicaoInfo = document.getElementById('res-posicao-info');
  const pseudonimoText = document.getElementById('res-pseudonimo');
  const tempoLista = document.getElementById('res-tempo-lista');
  const totalEventos = document.getElementById('res-total-eventos');
  const tbody = document.getElementById('tbody-eventos');

  // Atualiza status badge
  statusBadge.textContent = dados.statusNaData;
  statusBadge.className = 'badge badge-lg';
  if (dados.statusNaData === 'ATIVO') {
    statusBadge.classList.add('badge-ativo');
  } else if (dados.statusNaData === 'SUSPENSO') {
    statusBadge.classList.add('badge-suspenso');
  } else {
    statusBadge.classList.add('badge-removido');
  }

  // Atualiza órgão
  const orgaoBadge = document.getElementById('res-orgao-badge');
  const orgaoTexto = document.getElementById('res-orgao-texto');
  if (orgaoBadge) {
    orgaoBadge.textContent = dados.orgao || '-';
  }
  if (orgaoTexto) {
    orgaoTexto.textContent = dados.orgao ? `Fila de ${dados.orgao}` : '-';
  }

  // Atualiza posição calculada por tempo de espera por órgão (Regra v1.4)
  if (dados.statusNaData === 'ATIVO' && dados.posicaoNaData) {
    const filaDesc = dados.orgao ? ` na fila de ${dados.orgao}` : '';
    posicaoInfo.innerHTML = `Posição por tempo de espera${filaDesc}: <strong>${dados.posicaoNaData}º lugar</strong>`;
  } else if (dados.statusNaData === 'SUSPENSO') {
    posicaoInfo.innerHTML = `<em>Aguardando reativação (sem posição na fila)</em>`;
  } else if (dados.statusNaData === 'REMOVIDO') {
    const motivoTexto = dados.motivoRemocao ? ` por ${dados.motivoRemocao}` : '';
    posicaoInfo.innerHTML = `<em>Removido da fila${motivoTexto}</em>`;
  } else {
    posicaoInfo.innerHTML = `Posição: <strong>-</strong>`;
  }

  const inputData = document.getElementById('input-data-limite');
  if (inputData && dataLimite) {
    inputData.value = dataLimite.slice(0, 10);
  }
  pseudonimoText.textContent = dados.paciente;
  // Removido saiu da fila: o tempo em lista deixa de contar (mostra "-")
  tempoLista.textContent = dados.statusNaData === 'REMOVIDO'
    ? '-'
    : calcularTempoEmLista(dados.dataInclusao, dataLimite);
  totalEventos.textContent = dados.eventos ? dados.eventos.length : 0;

  // Botão "Ver na blockchain" da situação atual: a situação é resultado do último evento
  // até a data consultada, então o botão abre a transação desse evento.
  const botaoSituacao = document.getElementById('res-ver-blockchain');
  const ultimoEvento = dados.eventos && dados.eventos.length > 0 ? dados.eventos[dados.eventos.length - 1] : null;
  if (modoFabricReal && ultimoEvento && txIdValido(ultimoEvento.txId)) {
    botaoSituacao.href = linkDaTransacao(ultimoEvento.txId);
    botaoSituacao.title = `Transação do evento #${ultimoEvento.sequencia} (${ultimoEvento.tipo}), que deixou o paciente nesta situação`;
    botaoSituacao.classList.remove('hidden');
  } else {
    botaoSituacao.classList.add('hidden');
  }
  document.getElementById('nota-blockchain').classList.toggle('hidden', !modoFabricReal);

  // Renderiza a tabela de eventos (linha do tempo)
  tbody.innerHTML = '';
  if (!dados.eventos || dados.eventos.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" class="text-center" style="padding: 2rem;">Nenhum evento registrado até esta data.</td></tr>`;
  } else {
    dados.eventos.forEach(evt => {
      const tr = document.createElement('tr');

      let badgeTipoClass = 'badge-ativo';
      if (evt.tipo === 'SUSPENSAO') badgeTipoClass = 'badge-suspenso';
      if (evt.tipo === 'REMOCAO') badgeTipoClass = 'badge-removido';

      let detalhesTexto = '-';
      if (evt.tipo === 'INCLUSAO') {
        detalhesTexto = 'Inscrição na lista (início do tempo de espera)';
      } else if (evt.tipo === 'SUSPENSAO') {
        detalhesTexto = 'Suspensão temporária por condição clínica';
      } else if (evt.tipo === 'REATIVACAO') {
        detalhesTexto = 'Reativação clínica (retoma contagem de espera)';
      } else if (evt.tipo === 'REMOCAO') {
        detalhesTexto = `Remoção definitiva (${evt.motivo || 'concluído'})`;
      }

      const txAbrev = evt.txId ? evt.txId.substring(0, 20) + '...' : '-';

      // Na rede real, cada evento ganha o botão que abre a sua transação e o link do bloco
      const linksBlockchain = (modoFabricReal && txIdValido(evt.txId))
        ? `<div class="links-blockchain">
             <a class="btn btn-chip" href="${linkDaTransacao(evt.txId)}" target="_blank" rel="noopener">Ver na blockchain</a>
             <a href="${linkDaTransacao(evt.txId)}/bloco" target="_blank" rel="noopener" title="Bloco inteiro que contém esta transação">bloco</a>
           </div>`
        : '';

      tr.innerHTML = `
        <td><strong>#${evt.sequencia}</strong></td>
        <td>${formatarDataHora(evt.dataOcorrencia)}</td>
        <td><span class="badge ${badgeTipoClass}">${evt.tipo}</span></td>
        <td><span class="badge badge-cet">${evt.cet}</span></td>
        <td>
          ${detalhesTexto}
          <div class="id-evento">ID do evento: <code>${evt.idEventoOrigem || '-'}</code></div>
        </td>
        <td>
          <span class="hash-cell" title="${evt.txId || ''}">${txAbrev}</span>
          ${linksBlockchain}
        </td>
      `;
      tbody.appendChild(tr);
    });
  }

  document.getElementById('resultado-individual').classList.remove('hidden');
}

function mostrarErroIndividual(msg) {
  const errBox = document.getElementById('erro-individual');
  document.getElementById('erro-individual-texto').textContent = msg;
  errBox.classList.remove('hidden');
}

// ============================================================================
// Aba 2: Consulta da lista geral por Data
// ============================================================================
// Armazena o último resultado da consulta de fila para filtragem instantânea por CET sem novo fetch
let ultimoResultadoFila = null;

async function consultarFilaGeral(event) {
  if (event) event.preventDefault();

  const dataFila = document.getElementById('input-data-fila').value;
  if (!dataFila) {
    mostrarErroGeral('Por favor, selecione uma data para consulta da lista.');
    return;
  }

  document.getElementById('loading-geral').classList.remove('hidden');
  document.getElementById('resultado-geral').classList.add('hidden');
  document.getElementById('erro-geral').classList.add('hidden');

  try {
    const selectOrgao = document.getElementById('select-filtro-orgao');
    const orgaoFiltro = selectOrgao ? selectOrgao.value : '';
    const selectCet = document.getElementById('select-filtro-cet');
    const cetFiltro = selectCet ? selectCet.value : '';

    let url = `${API_URL}/lista?data=${encodeURIComponent(dataFila)}`;
    if (orgaoFiltro) {
      url += `&orgao=${encodeURIComponent(orgaoFiltro)}`;
    }

    const res = await fetch(url);
    const dados = await res.json().catch(() => ({}));

    if (!res.ok) {
      throw new Error(dados.mensagem || dados.erro || `Erro HTTP ${res.status}`);
    }

    if (selectCet && selectCet.options.length <= 1) {
      await carregarCetsDisponiveis();
    }

    ultimoResultadoFila = dados;
    renderizarFilaGeral(dados, selectCet ? selectCet.value : cetFiltro);
  } catch (err) {
    mostrarErroGeral(tratarMensagemErro(err));
  } finally {
    document.getElementById('loading-geral').classList.add('hidden');
  }
}

// Aplica o filtro de CET instantaneamente sobre o resultado atual
function aplicarFiltroCet() {
  const selectCet = document.getElementById('select-filtro-cet');
  const cetFiltro = selectCet ? selectCet.value : '';
  if (ultimoResultadoFila) {
    renderizarFilaGeral(ultimoResultadoFila, cetFiltro);
  } else {
    consultarFilaGeral();
  }
}

function renderizarFilaGeral(dados, cetFiltro = '') {
  // Corrige os campos vindos do Contrato v1.2: usa dados.dataConsulta
  const dataRef = dados.dataConsulta || dados.data || '';
  document.getElementById('metric-data').textContent = formatarDataSimples(dataRef);

  let pacientes = dados.pacientes || [];
  if (cetFiltro) {
    pacientes = pacientes.filter(p => p.cet === cetFiltro);
  }

  document.getElementById('metric-total').textContent = pacientes.length;

  let ativos = 0;
  let suspensos = 0;
  let removidos = 0;

  const tbody = document.getElementById('tbody-fila');
  tbody.innerHTML = '';

  if (pacientes.length === 0) {
    const descOrgao = dados.orgaoFiltro ? ` para o órgão ${dados.orgaoFiltro}` : '';
    const descCet = cetFiltro ? ` pela ${cetFiltro}` : '';
    tbody.innerHTML = `<tr><td colspan="8" class="text-center" style="padding: 2rem;">Nenhum paciente registrado na lista nesta data${descOrgao}${descCet}.</td></tr>`;
  } else {
    pacientes.forEach(p => {
      let badgeClass = 'badge-ativo';
      if (p.status === 'ATIVO') {
        ativos++;
        badgeClass = 'badge-ativo';
      } else if (p.status === 'SUSPENSO') {
        suspensos++;
        badgeClass = 'badge-suspenso';
      } else if (p.status === 'REMOVIDO') {
        removidos++;
        badgeClass = 'badge-removido';
      }

      const posFormatada = (p.status === 'ATIVO' && p.posicao) ? `${p.posicao}º` : '-';
      // Removido saiu da fila: o tempo em lista deixa de contar (mostra "-")
      const tempoEspera = p.status === 'REMOVIDO' ? '-' : calcularTempoEmLista(p.dataInclusao, dataRef);
      const pseudonimoCurto = p.paciente.substring(0, 24) + '...';
      const statusDesc = p.status === 'REMOVIDO' && p.motivoRemocao
        ? `${p.status} (${p.motivoRemocao})`
        : p.status;

      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td><strong>${posFormatada}</strong></td>
        <td><span class="badge badge-orgao">${p.orgao || '-'}</span></td>
        <td><span class="text-muted" style="font-size: 0.85rem;">${tempoEspera}</span></td>
        <td>
          <div style="display: inline-flex; align-items: center; gap: 0.4rem;">
            <code class="font-mono" style="font-size: 0.85rem;" title="${p.paciente}">${pseudonimoCurto}</code>
            <button type="button" class="btn btn-copy-icon" onclick="copiarTexto('${p.paciente}', this)" title="Copiar hash completo (${p.paciente})">
              📋
            </button>
          </div>
        </td>
        <td><span class="badge badge-cet">${p.cet || '-'}</span></td>
        <td><span class="badge ${badgeClass}">${statusDesc}</span></td>
        <td><small class="text-muted font-mono">${p.ultimoEvento || '-'}</small></td>
        <td>
          <button class="btn btn-chip" onclick="abrirHistoricoDoPaciente('${p.paciente}', '${dataRef}')" title="Abrir a consulta individual deste paciente">
            Consulta Individual
          </button>
        </td>
      `;
      tbody.appendChild(tr);
    });
  }

  document.getElementById('metric-ativos').textContent = ativos;
  document.getElementById('metric-suspensos').textContent = suspensos;
  const elRemovidos = document.getElementById('metric-removidos');
  if (elRemovidos) elRemovidos.textContent = removidos;

  document.getElementById('resultado-geral').classList.remove('hidden');
}

// Copia o texto para a área de transferência com feedback visual no botão
function copiarTexto(texto, btn) {
  if (!texto) return;
  navigator.clipboard.writeText(texto).then(() => {
    if (btn) {
      const original = btn.textContent;
      btn.textContent = '✓';
      btn.title = 'Hash copiado para a área de transferência!';
      setTimeout(() => {
        btn.textContent = original;
        btn.title = `Copiar hash completo (${texto})`;
      }, 1500);
    }
  }).catch(() => {
    prompt('Copie o hash abaixo:', texto);
  });
}

function abrirHistoricoDoPaciente(pseudonimo, data) {
  trocarAba('individual');
  document.getElementById('input-pseudonimo').value = pseudonimo;
  document.getElementById('input-data-limite').value = data;
  consultarPaciente();
}

function mostrarErroGeral(msg) {
  const errBox = document.getElementById('erro-geral');
  document.getElementById('erro-geral-texto').textContent = msg;
  errBox.classList.remove('hidden');
}

// ============================================================================
// Aba 3: Calculador de Pseudônimo (Web Crypto API + Fallback HMAC JS Puro)
// ============================================================================
async function gerarPseudonimoManual(event) {
  if (event) event.preventDefault();

  const id = document.getElementById('input-identificador-real').value.trim();
  const segredo = document.getElementById('input-segredo').value.trim();

  if (!id || !segredo) return;

  let hashHex = '';

  // 1. Tenta Web Crypto API (ativo em localhost e https)
  if (window.crypto && window.crypto.subtle && typeof window.crypto.subtle.importKey === 'function') {
    try {
      const encoder = new TextEncoder();
      const keyData = encoder.encode(segredo);
      const messageData = encoder.encode(id);

      const cryptoKey = await window.crypto.subtle.importKey(
        'raw',
        keyData,
        { name: 'HMAC', hash: 'SHA-256' },
        false,
        ['sign']
      );

      const signature = await window.crypto.subtle.sign('HMAC', cryptoKey, messageData);
      const hashArray = Array.from(new Uint8Array(signature));
      hashHex = hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
    } catch (err) {
      console.warn('Falha no Web Crypto API, usando fallback JS puro:', err);
    }
  }

  // 2. Fallback puro em JS (funciona em qualquer contexto, inclusive HTTP via IP no servidor do CEFET)
  if (!hashHex && typeof window.calcularHmacSha256Puro === 'function') {
    hashHex = window.calcularHmacSha256Puro(segredo, id);
  }

  if (hashHex) {
    document.getElementById('pseudonimo-gerado-texto').textContent = hashHex;
    document.getElementById('resultado-pseudonimo-box').classList.remove('hidden');
  } else {
    alert('Não foi possível calcular o pseudônimo criptográfico neste navegador.');
  }
}

function copiarPseudonimo() {
  const texto = document.getElementById('pseudonimo-gerado-texto').textContent;
  if (!texto) return;
  navigator.clipboard.writeText(texto).then(() => {
    alert('Pseudônimo copiado para a área de transferência!');
  });
}

function usarNaConsulta() {
  const texto = document.getElementById('pseudonimo-gerado-texto').textContent;
  if (!texto) return;

  trocarAba('individual');
  document.getElementById('input-pseudonimo').value = texto;
  consultarPaciente();
}

// ============================================================================
// Utilitários de Formatação
// ============================================================================
function formatarDataSimples(dataStr) {
  if (!dataStr) return '-';
  const partes = dataStr.split('T')[0].split('-');
  if (partes.length === 3) {
    return `${partes[2]}/${partes[1]}/${partes[0]}`;
  }
  return dataStr;
}

function formatarDataHora(isoStr) {
  if (!isoStr) return '-';
  try {
    const d = new Date(isoStr);
    const dia = String(d.getUTCDate()).padStart(2, '0');
    const mes = String(d.getUTCMonth() + 1).padStart(2, '0');
    const ano = d.getUTCFullYear();
    const hora = String(d.getUTCHours()).padStart(2, '0');
    const min = String(d.getUTCMinutes()).padStart(2, '0');
    return `${dia}/${mes}/${ano} ${hora}:${min} UTC`;
  } catch {
    return isoStr;
  }
}

function calcularTempoEmLista(dataInclusaoISO, dataCorteStr) {
  if (!dataInclusaoISO) return '-';
  try {
    const inicio = new Date(dataInclusaoISO);
    let fim;
    if (dataCorteStr) {
      fim = new Date(dataCorteStr.includes('T') ? dataCorteStr : `${dataCorteStr}T23:59:59.999Z`);
    } else {
      fim = new Date();
    }
    const diffMs = fim.getTime() - inicio.getTime();
    if (diffMs < 0) return '0 dias';
    const dias = Math.floor(diffMs / (1000 * 60 * 60 * 24));
    if (dias === 0) return '< 1 dia';
    if (dias === 1) return '1 dia';
    return `${dias} dias`;
  } catch {
    return '-';
  }
}
