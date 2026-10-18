import crypto from 'crypto';
import { Evento, TipoEvento } from './validacao';

// Estrutura de um evento ja registrado na blockchain (com txId e timestamp da gravacao)
export interface EventoGravado extends Evento {
  txId: string;
  gravadoEm: string;
}

// Estado consolidado de um paciente no World State conforme o Contrato v1.2
export interface EstadoPaciente {
  paciente: string;
  status: 'ATIVO' | 'SUSPENSO' | 'REMOVIDO';
  posicao: number | null;
  motivoRemocao: string | null;
  ultimoEvento: string;
  dataInclusao: string;
}

export class FabricFalso {
  // Armazena todos os eventos por idEventoOrigem para garantir idempotencia (chave unica)
  private eventosPorId = new Map<string, EventoGravado>();

  // Armazena a lista de eventos de cada paciente
  private eventosPorPaciente = new Map<string, EventoGravado[]>();

  // Grava uma movimentacao simulando o chaincode RegistrarMovimentacao
  public registrarMovimentacao(
    evento: Evento,
    cetAutenticada: string
  ): { txId: string; timestamp: string } {
    // 1. Confere se a CET que enviou a requisicao confere com a organizacao que assina
    if (evento.cet !== cetAutenticada) {
      const erro: any = new Error(
        `Organizacao nao autorizada: token pertence a ${cetAutenticada}, mas o evento e da ${evento.cet}`
      );
      erro.codigo = 'CET_NAO_AUTORIZADA';
      throw erro;
    }

    // 2. Idempotencia: recusa se o idEventoOrigem ja foi gravado
    if (this.eventosPorId.has(evento.idEventoOrigem)) {
      const erro: any = new Error(
        `Evento duplicado: idEventoOrigem ${evento.idEventoOrigem} ja existe no ledger`
      );
      erro.codigo = 'EVENTO_DUPLICADO';
      throw erro;
    }

    // 3. Gera um txId simulado de 64 caracteres hexadecimais (padrao SHA-256 do Fabric)
    const txId = crypto
      .createHash('sha256')
      .update(evento.idEventoOrigem + Date.now().toString())
      .digest('hex');

    const gravadoEm = new Date().toISOString();

    const eventoGravado: EventoGravado = {
      ...evento,
      txId,
      gravadoEm,
    };

    // 4. Salva no mapa de eventos
    this.eventosPorId.set(evento.idEventoOrigem, eventoGravado);

    const historico = this.eventosPorPaciente.get(evento.paciente) || [];
    historico.push(eventoGravado);
    this.eventosPorPaciente.set(evento.paciente, historico);

    return { txId, timestamp: gravadoEm };
  }

  // Consulta a lista inteira numa data especifica simulando a funcao ListaNaData do Chaincode v1.2
  // Regra de Modelo v1.2:
  // - Entram na contagem de posicao apenas pacientes ATIVO na data consultada
  // - Ordem e pela dataInclusao (dataOcorrencia da INCLUSAO). Quem espera ha mais tempo fica na frente
  // - Desempate pelo idEventoOrigem da inclusao (garante unicidade estrita)
  // - Suspensos e Removidos recebem posicao: null
  public listaNaData(dataISO: string): {
    dataConsulta: string;
    totalPacientes: number;
    pacientes: EstadoPaciente[];
  } {
    const limite = dataISO.includes('T') ? dataISO : `${dataISO}T23:59:59.999Z`;

    interface PacienteProcessado {
      paciente: string;
      status: 'ATIVO' | 'SUSPENSO' | 'REMOVIDO';
      dataInclusao: string;
      idEventoInclusao: string;
      ultimoEvento: string;
      motivoRemocao: string | null;
      posicao: number | null;
    }

    const processados: PacienteProcessado[] = [];

    // 1. Reconstrói o estado temporal de cada paciente ate a data de corte
    for (const [pseudonimo, eventos] of this.eventosPorPaciente.entries()) {
      const eventosAteData = eventos
        .filter((e) => e.dataOcorrencia <= limite)
        .sort((a, b) => {
          const comp = a.dataOcorrencia.localeCompare(b.dataOcorrencia);
          if (comp !== 0) return comp;
          return a.sequencia - b.sequencia;
        });

      if (eventosAteData.length === 0) continue;

      let status: 'ATIVO' | 'SUSPENSO' | 'REMOVIDO' = 'ATIVO';
      let motivoRemocao: string | null = null;
      let dataInclusao = '';
      let idEventoInclusao = '';

      for (const e of eventosAteData) {
        if (e.tipo === 'INCLUSAO') {
          status = 'ATIVO';
          dataInclusao = e.dataOcorrencia;
          idEventoInclusao = e.idEventoOrigem;
        } else if (e.tipo === 'REATIVACAO') {
          status = 'ATIVO';
        } else if (e.tipo === 'SUSPENSAO') {
          status = 'SUSPENSO';
        } else if (e.tipo === 'REMOCAO') {
          status = 'REMOVIDO';
          motivoRemocao = e.motivo ?? null;
        }
      }

      // Se nao encontrou evento de inclusao, usa a data do primeiro evento
      if (!dataInclusao && eventosAteData.length > 0) {
        dataInclusao = eventosAteData[0].dataOcorrencia;
        idEventoInclusao = eventosAteData[0].idEventoOrigem;
      }

      const ultimoEvento = eventosAteData[eventosAteData.length - 1].idEventoOrigem;

      processados.push({
        paciente: pseudonimo,
        status,
        dataInclusao,
        idEventoInclusao,
        ultimoEvento,
        motivoRemocao,
        posicao: null,
      });
    }

    // 2. Separa os pacientes ATIVOS e calcula a posicao por tempo de espera
    const ativos = processados.filter((p) => p.status === 'ATIVO');
    ativos.sort((a, b) => {
      // Ordena por dataInclusao ascendente (quem espera ha mais tempo fica em 1º)
      const compData = a.dataInclusao.localeCompare(b.dataInclusao);
      if (compData !== 0) return compData;
      // Critério de desempate determinístico: idEventoOrigem da inclusão
      return a.idEventoInclusao.localeCompare(b.idEventoInclusao);
    });

    // Atribui posições 1, 2, 3... aos ativos
    ativos.forEach((p, idx) => {
      p.posicao = idx + 1;
    });

    // 3. Separa suspensos e removidos
    const suspensos = processados.filter((p) => p.status === 'SUSPENSO');
    suspensos.sort((a, b) => a.dataInclusao.localeCompare(b.dataInclusao));

    const removidos = processados.filter((p) => p.status === 'REMOVIDO');
    removidos.sort((a, b) => a.dataInclusao.localeCompare(b.dataInclusao));

    // Junta na lista final: Ativos primeiro por posicao, depois Suspensos, depois Removidos
    const listaFinal = [...ativos, ...suspensos, ...removidos].map((p) => ({
      paciente: p.paciente,
      status: p.status,
      posicao: p.posicao,
      motivoRemocao: p.motivoRemocao,
      ultimoEvento: p.ultimoEvento,
      dataInclusao: p.dataInclusao,
    }));

    return {
      dataConsulta: dataISO,
      totalPacientes: listaFinal.length,
      pacientes: listaFinal,
    };
  }

  // Consulta a linha do tempo de um paciente simulando a funcao LinhaDoTempo
  public linhaDoTempo(pseudonimo: string, dataLimiteISO?: string) {
    const historicoCompleto = this.eventosPorPaciente.get(pseudonimo) || [];

    // Filtra pela data limite, se fornecida
    let eventosFiltrados = historicoCompleto;
    if (dataLimiteISO) {
      const limite = dataLimiteISO.includes('T')
        ? dataLimiteISO
        : `${dataLimiteISO}T23:59:59.999Z`;

      eventosFiltrados = historicoCompleto.filter(
        (e) => e.dataOcorrencia <= limite
      );
    }

    // Ordena cronologicamente por data e sequencia
    eventosFiltrados.sort((a, b) => {
      const compData = a.dataOcorrencia.localeCompare(b.dataOcorrencia);
      if (compData !== 0) return compData;
      return a.sequencia - b.sequencia;
    });

    // Se nao encontrou nenhum evento do paciente ate a data
    if (eventosFiltrados.length === 0) {
      return null;
    }

    // Calcula o status do paciente a partir do historico ate a data
    let statusNaData: 'ATIVO' | 'SUSPENSO' | 'REMOVIDO' = 'ATIVO';
    let motivoRemocao: string | null = null;
    let dataInclusao = '';

    for (const e of eventosFiltrados) {
      if (e.tipo === 'INCLUSAO') {
        statusNaData = 'ATIVO';
        dataInclusao = e.dataOcorrencia;
      } else if (e.tipo === 'REATIVACAO') {
        statusNaData = 'ATIVO';
      } else if (e.tipo === 'SUSPENSAO') {
        statusNaData = 'SUSPENSO';
      } else if (e.tipo === 'REMOCAO') {
        statusNaData = 'REMOVIDO';
        motivoRemocao = e.motivo ?? null;
      }
    }

    if (!dataInclusao && eventosFiltrados.length > 0) {
      dataInclusao = eventosFiltrados[0].dataOcorrencia;
    }

    // Se estiver ativo, calcula sua posicao na data consultada a partir da lista
    let posicaoNaData: number | null = null;
    if (statusNaData === 'ATIVO' && dataLimiteISO) {
      const estadoLista = this.listaNaData(dataLimiteISO);
      const registro = estadoLista.pacientes.find((p) => p.paciente === pseudonimo);
      if (registro) {
        posicaoNaData = registro.posicao;
      }
    } else if (statusNaData === 'ATIVO' && !dataLimiteISO) {
      // Se nao informou data, calcula a posicao no momento atual
      const agoraISO = new Date().toISOString();
      const estadoLista = this.listaNaData(agoraISO);
      const registro = estadoLista.pacientes.find((p) => p.paciente === pseudonimo);
      if (registro) {
        posicaoNaData = registro.posicao;
      }
    }

    return {
      paciente: pseudonimo,
      statusNaData,
      posicaoNaData,
      motivoRemocao,
      dataInclusao,
      eventos: eventosFiltrados,
    };
  }

  // Metodo util para testes: limpa a memoria
  public limpar() {
    this.eventosPorId.clear();
    this.eventosPorPaciente.clear();
  }
}

// Instancia singleton do chaincode falso em memoria
export const fabricFalso = new FabricFalso();
