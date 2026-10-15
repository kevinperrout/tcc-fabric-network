import crypto from 'crypto';
import { Evento, TipoEvento } from './validacao';

// Estrutura de um evento ja registrado na blockchain (com txId e timestamp da gravacao)
export interface EventoGravado extends Evento {
  txId: string;
  gravadoEm: string;
}

// Estado consolidado de um paciente no World State
export interface EstadoPaciente {
  paciente: string;
  status: 'ATIVO' | 'SUSPENSO' | 'REMOVIDO';
  posicao: number | null;
  motivoRemocao: string | null;
  ultimaSequencia: number;
  ultimoEventoId: string;
  atualizadoEm: string;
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

  // Consulta a linha do tempo de um paciente simulando a funcao LinhaDoTempo
  public linhaDoTempo(pseudonimo: string, dataLimiteISO?: string) {
    const historicoCompleto = this.eventosPorPaciente.get(pseudonimo) || [];

    // Filtra pela data limite, se fornecida
    let eventosFiltrados = historicoCompleto;
    if (dataLimiteISO) {
      // Normaliza para incluir o dia inteiro se for apenas AAAA-MM-DD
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

    // Se nao encontrou nenhum evento do paciente
    if (eventosFiltrados.length === 0) {
      return null;
    }

    // Calcula o status e posicao do paciente a partir do ultimo evento ate a data
    const ultimoEvento = eventosFiltrados[eventosFiltrados.length - 1];
    let statusNaData: 'ATIVO' | 'SUSPENSO' | 'REMOVIDO' = 'ATIVO';

    for (const e of eventosFiltrados) {
      if (e.tipo === 'INCLUSAO' || e.tipo === 'REATIVACAO') {
        statusNaData = 'ATIVO';
      } else if (e.tipo === 'SUSPENSAO') {
        statusNaData = 'SUSPENSO';
      } else if (e.tipo === 'REMOCAO') {
        statusNaData = 'REMOVIDO';
      }
    }

    return {
      paciente: pseudonimo,
      statusNaData,
      posicaoNaData: ultimoEvento.posicao ?? null,
      motivoRemocao: ultimoEvento.motivo ?? null,
      eventos: eventosFiltrados,
    };
  }

  // Consulta a lista inteira numa data especifica simulando a funcao ListaNaData
  public listaNaData(dataISO: string) {
    const limite = dataISO.includes('T') ? dataISO : `${dataISO}T23:59:59.999Z`;
    const resultado: any[] = [];

    // Para cada paciente, reconstrói o estado ate a data
    for (const [pseudonimo, eventos] of this.eventosPorPaciente.entries()) {
      const eventosAteData = eventos
        .filter((e) => e.dataOcorrencia <= limite)
        .sort((a, b) => a.dataOcorrencia.localeCompare(b.dataOcorrencia));

      if (eventosAteData.length === 0) continue;

      let status: 'ATIVO' | 'SUSPENSO' | 'REMOVIDO' = 'ATIVO';
      let posicao: number | null = null;
      let motivoRemocao: string | null = null;

      for (const e of eventosAteData) {
        if (e.tipo === 'INCLUSAO' || e.tipo === 'REATIVACAO') {
          status = 'ATIVO';
        } else if (e.tipo === 'SUSPENSAO') {
          status = 'SUSPENSO';
        } else if (e.tipo === 'REMOCAO') {
          status = 'REMOVIDO';
          motivoRemocao = e.motivo ?? null;
        }

        if (e.posicao !== undefined && e.posicao !== null) {
          posicao = e.posicao;
        }
      }

      resultado.push({
        paciente: pseudonimo,
        status,
        posicao,
        motivoRemocao,
        ultimoEvento: eventosAteData[eventosAteData.length - 1].idEventoOrigem,
      });
    }

    // Ordena os ativos primeiro por posicao, se houver
    resultado.sort((a, b) => {
      if (a.posicao && b.posicao) return a.posicao - b.posicao;
      return a.paciente.localeCompare(b.paciente);
    });

    return {
      dataConsulta: dataISO,
      totalPacientes: resultado.length,
      pacientes: resultado,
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
