/**
 * Portal de Transparência e Auditoria da Fila de Transplantes (SNT)
 * Camada de Event Sourcing & Hyperledger Fabric 2.5 LTS
 * TCC 2 — CEFET/RJ Campus Nova Friburgo
 */

// Define URL base da API
const API_URL = (window.location.port === '3000') 
  ? window.location.origin 
  : 'http://localhost:3000';

// Exemplos pré-configurados do Simulador (Cenários da Seção 4.4 do TCC 1)
const EXEMPLOS_SIMULACAO = {
  C1_1: {
    pseudonimo: 'ddf53d50fbf26bc8584d5075b6ae9ec12093d0e6f43462f17eb82fd8511dc9ec',
    dataSugerida: '2026-03-01',
    descricao: 'Cenário 1: Inclusão simples ativa (Posição 15)'
  },
  C2_1: {
    pseudonimo: '54c370ada040f4f1a983623cd7dc2a93d5fab4367d5ee9a69ae0eb49c75132ff',
    dataSugerida: '2026-03-15',
    descricao: 'Cenário 2: Suspensão e Reativação clínica (Posição 9)'
  },
  C3_1: {
    pseudonimo: '5cd37c1279f7a037886291541405105b07131915dd1fc96f13e7a6a86b14ec25',
    dataSugerida: '2026-04-01',
    descricao: 'Cenário 3: Evolução na fila por critérios clínicos (Posição 14 até 5)'
  },
  C4_1: {
    pseudonimo: '5263b887ff447b437a1988c7690b4e1123dcee58893d580dc218d3cd4fd0bf1d',
    dataSugerida: '2026-05-15',
    descricao: 'Cenário 4: Remoção definitiva por transplante bem-sucedido'
  }
};

// ============================================================================
// Inicialização
// ============================================================================
document.addEventListener('DOMContentLoaded', () => {
  verificarStatusApi();
  // Configura data máxima permitida para o ano do TCC (2026)
  const hoje = new Date().toISOString().split('T')[0];
  const inputDataLimite = document.getElementById('input-data-limite');
  if (inputDataLimite) inputDataLimite.value = '2026-04-01';
});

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
      const modoDesc = dados.modo === 'CHAINCODE_FALSO_MEMORIA' 
        ? 'API Online (Modo Simulação)' 
        : 'API Online (Fabric Real)';
      statusText.textContent = modoDesc;
    } else {
      throw new Error(`HTTP ${res.status}`);
    }
  } catch (err) {
    statusDot.className = 'status-dot offline';
    statusText.textContent = 'API Indisponível (porta 3000)';
  }
}

// ============================================================================
// Navegação por Abas
// ============================================================================
function trocarAba(nomeAba) {
  // Atualiza botões
  document.querySelectorAll('.tab-button').forEach(btn => btn.classList.remove('active'));
  const btnAtivo = document.getElementById(`tab-btn-${nomeAba}`);
  if (btnAtivo) btnAtivo.classList.add('active');

  // Atualiza painéis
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

  // Dispara a consulta automaticamente
  consultarPaciente();
}

async function consultarPaciente(event) {
  if (event) event.preventDefault();

  const pseudonimo = document.getElementById('input-pseudonimo').value.trim();
  const dataLimite = document.getElementById('input-data-limite').value;

  if (!pseudonimo) {
    mostrarErroIndividual('Por favor, informe o pseudônimo do paciente.');
    return;
  }

  // UI States
  document.getElementById('loading-individual').classList.remove('hidden');
  document.getElementById('resultado-individual').classList.add('hidden');
  document.getElementById('erro-individual').classList.add('hidden');

  try {
    let url = `${API_URL}/pacientes/${encodeURIComponent(pseudonimo)}/historico`;
    if (dataLimite) {
      url += `?data=${encodeURIComponent(dataLimite)}`;
    }

    const res = await fetch(url);
    const dados = await res.json();

    if (!res.ok) {
      throw new Error(dados.mensagem || dados.erro || `Erro HTTP ${res.status}`);
    }

    renderizarHistoricoIndividual(dados, dataLimite);
  } catch (err) {
    mostrarErroIndividual(err.message);
  } finally {
    document.getElementById('loading-individual').classList.add('hidden');
  }
}

function renderizarHistoricoIndividual(dados, dataLimite) {
  const statusBadge = document.getElementById('res-status-badge');
  const posicaoInfo = document.getElementById('res-posicao-info');
  const dataCorte = document.getElementById('res-data-corte');
  const pseudonimoText = document.getElementById('res-pseudonimo');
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

  // Atualiza posição
  if (dados.posicaoNaData) {
    posicaoInfo.innerHTML = `Posição na fila: <strong>${dados.posicaoNaData}º lugar</strong>`;
  } else if (dados.statusNaData === 'REMOVIDO') {
    posicaoInfo.innerHTML = `<em>Paciente removido da fila</em>`;
  } else if (dados.statusNaData === 'SUSPENSO') {
    posicaoInfo.innerHTML = `<em>Aguardando reativação (posição congelada)</em>`;
  } else {
    posicaoInfo.innerHTML = `Posição: <strong>-</strong>`;
  }

  dataCorte.textContent = dataLimite ? formatarDataSimples(dataLimite) : 'Momento Atual';
  pseudonimoText.textContent = dados.paciente;
  totalEventos.textContent = dados.eventos ? dados.eventos.length : 0;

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
      if (evt.tipo === 'MUDANCA_POSICAO') badgeTipoClass = 'badge-cet';

      let detalhesTexto = '-';
      if (evt.tipo === 'MUDANCA_POSICAO' && evt.posicao) {
        detalhesTexto = `Nova posição: ${evt.posicao}º`;
      } else if (evt.tipo === 'REMOCAO' && evt.motivo) {
        detalhesTexto = `Motivo: ${evt.motivo}`;
      } else if (evt.tipo === 'INCLUSAO' && evt.posicao) {
        detalhesTexto = `Posição inicial: ${evt.posicao}º`;
      }

      const txAbrev = evt.txId ? evt.txId.substring(0, 20) + '...' : '-';

      tr.innerHTML = `
        <td><strong>#${evt.sequencia}</strong></td>
        <td>${formatarDataHora(evt.dataOcorrencia)}</td>
        <td><span class="badge ${badgeTipoClass}">${evt.tipo}</span></td>
        <td><span class="badge badge-cet">${evt.cet}</span></td>
        <td>${detalhesTexto}</td>
        <td>
          <span class="hash-cell" title="${evt.txId || ''}">${txAbrev}</span>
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
// Aba 2: Consulta da Fila Geral por Data
// ============================================================================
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
    const res = await fetch(`${API_URL}/lista?data=${encodeURIComponent(dataFila)}`);
    const dados = await res.json();

    if (!res.ok) {
      throw new Error(dados.mensagem || dados.erro || `Erro HTTP ${res.status}`);
    }

    renderizarFilaGeral(dados);
  } catch (err) {
    mostrarErroGeral(err.message);
  } finally {
    document.getElementById('loading-geral').classList.add('hidden');
  }
}

function renderizarFilaGeral(dados) {
  document.getElementById('metric-data').textContent = formatarDataSimples(dados.data);
  document.getElementById('metric-total').textContent = dados.totalPacientes || 0;

  let ativos = 0;
  let suspensos = 0;

  const tbody = document.getElementById('tbody-fila');
  tbody.innerHTML = '';

  if (!dados.pacientes || dados.pacientes.length === 0) {
    tbody.innerHTML = `<tr><td colspan="5" class="text-center" style="padding: 2rem;">Nenhum paciente registrado na lista nesta data.</td></tr>`;
  } else {
    dados.pacientes.forEach(p => {
      if (p.status === 'ATIVO') ativos++;
      if (p.status === 'SUSPENSO') suspensos++;

      const tr = document.createElement('tr');
      const badgeClass = p.status === 'ATIVO' ? 'badge-ativo' : 'badge-suspenso';
      const posFormatada = p.posicao ? `${p.posicao}º` : '-';
      const pseudonimoCurto = p.paciente.substring(0, 24) + '...';

      tr.innerHTML = `
        <td><strong>${posFormatada}</strong></td>
        <td>
          <code class="font-mono" style="font-size: 0.85rem;" title="${p.paciente}">${pseudonimoCurto}</code>
        </td>
        <td><span class="badge ${badgeClass}">${p.status}</span></td>
        <td><small class="text-muted">${formatarDataHora(p.atualizadoEm)}</small></td>
        <td>
          <button class="btn btn-chip" onclick="abrirHistoricoDoPaciente('${p.paciente}', '${dados.data}')">
            Auditar
          </button>
        </td>
      `;
      tbody.appendChild(tr);
    });
  }

  document.getElementById('metric-ativos').textContent = ativos;
  document.getElementById('metric-suspensos').textContent = suspensos;
  document.getElementById('resultado-geral').classList.remove('hidden');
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
// Aba 3: Calculador de Pseudônimo (HMAC-SHA256 Nativo via Web Crypto API)
// ============================================================================
async function gerarPseudonimoManual(event) {
  if (event) event.preventDefault();

  const id = document.getElementById('input-identificador-real').value.trim();
  const segredo = document.getElementById('input-segredo').value.trim();

  if (!id || !segredo) return;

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
  const hashHex = hashArray.map(b => b.toString(16).padStart(2, '0')).join('');

  document.getElementById('pseudonimo-gerado-texto').textContent = hashHex;
  document.getElementById('resultado-pseudonimo-box').classList.remove('hidden');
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
  const partes = dataStr.split('-');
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
