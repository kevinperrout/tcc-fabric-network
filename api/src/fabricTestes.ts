import crypto from 'crypto';
import { config } from './config';
import { Evento, TipoEvento, TipoOrgao, FORMATO_PSEUDONIMO, FORMATO_ID_EVENTO, FORMATO_CET } from './validacao';

// Estrutura de um evento ja registrado na blockchain (com txId e timestamp da gravacao)
export interface EventoGravado extends Evento {
  txId: string;
  gravadoEm: string;
}

// Estado consolidado de um paciente no World State conforme o Contrato v1.4
export interface EstadoPaciente {
  paciente: string;
  cet: string;
  orgao: TipoOrgao;
  status: 'ATIVO' | 'SUSPENSO' | 'REMOVIDO';
  posicao: number | null;
  motivoRemocao: string | null;
  ultimoEvento: string;
  dataInclusao: string;
}

export class FabricTestes {
  // Armazena todos os eventos por idEventoOrigem para garantir idempotencia (chave unica)
  private eventosPorId = new Map<string, EventoGravado>();

  // Armazena a lista de eventos de cada paciente
  private eventosPorPaciente = new Map<string, EventoGravado[]>();

  private readonly iniciadoEm = new Date().toISOString();

  // Cria um erro no mesmo formato do chaincode real: a mensagem comeca com o codigo
  // (contrato v1.5, secao 3.2) e o campo "codigo" ajuda a API a escolher o HTTP.
  private erro(codigo: string, mensagem: string): Error {
    const e: any = new Error(`${codigo}: ${mensagem}`);
    e.codigo = codigo;
    return e;
  }

  // Grava uma movimentacao simulando o chaincode RegistrarMovimentacao.
  // As conferencias seguem a mesma ordem que o chaincode real vai seguir.
  public registrarMovimentacao(
    evento: Evento,
    cetAutenticada: string
  ): { txId: string; timestamp: string } {
    // 1. Formato (o chaincode confere de novo, sem depender da API)
    if (!FORMATO_PSEUDONIMO.test(evento.paciente) || !FORMATO_ID_EVENTO.test(evento.idEventoOrigem) || !FORMATO_CET.test(evento.cet)) {
      throw this.erro('DADOS_INVALIDOS', 'paciente, idEventoOrigem ou cet fora do formato do contrato');
    }

    // 2. Confere se a CET esta credenciada na configuracao e corresponde a organizacao que assina
    const cetCadastrada = config.fabric.cets.find((c) => c.nome === cetAutenticada);
    if (!cetCadastrada) {
      throw this.erro('CET_NAO_AUTORIZADA', `a organizacao ${cetAutenticada} nao esta credenciada como CET ativa`);
    }
    if (evento.cet !== cetAutenticada) {
      throw this.erro(
        'CET_NAO_AUTORIZADA',
        `token pertence a ${cetAutenticada}, mas o evento e da ${evento.cet}`
      );
    }

    // 3. Idempotencia: recusa se o idEventoOrigem ja foi gravado
    if (this.eventosPorId.has(evento.idEventoOrigem)) {
      throw this.erro(
        'EVENTO_DUPLICADO',
        `idEventoOrigem ${evento.idEventoOrigem} ja existe no ledger`
      );
    }

    // 4. Regras de integridade (contrato v1.4, secao 3.1): compara o evento novo
    //    com a situacao atual do paciente, que e o resultado dos eventos ja gravados.
    const anteriores = this.eventosPorPaciente.get(evento.paciente) || [];
    const ultimo = anteriores[anteriores.length - 1];

    if (!ultimo) {
      // Paciente ainda nao existe: o primeiro evento tem que ser a INCLUSAO com sequencia 1
      if (evento.tipo !== 'INCLUSAO') {
        throw this.erro('TRANSICAO_INVALIDA', `paciente ainda nao incluido; ${evento.tipo} nao permitido`);
      }
      if (evento.sequencia !== 1) {
        throw this.erro('TRANSICAO_INVALIDA', `a INCLUSAO deve ter sequencia 1, recebido ${evento.sequencia}`);
      }
    } else {
      const statusAtual = this.statusDepoisDe(ultimo.tipo);
      const cetDoPaciente = anteriores[0].cet; // CET que fez a INCLUSAO
      const orgaoDoPaciente = anteriores[0].orgao; // Orgao registrado na INCLUSAO

      // Regra 8 (v1.4): consistencia do orgao
      if (evento.orgao !== orgaoDoPaciente) {
        throw this.erro(
          'DADOS_INVALIDOS',
          `paciente pertence a lista de ${orgaoDoPaciente}, orgao ${evento.orgao} invalido`
        );
      }

      // Transicoes permitidas a partir do status atual
      const permitido =
        (evento.tipo === 'SUSPENSAO' && statusAtual === 'ATIVO') ||
        (evento.tipo === 'REATIVACAO' && statusAtual === 'SUSPENSO') ||
        (evento.tipo === 'REMOCAO' && (statusAtual === 'ATIVO' || statusAtual === 'SUSPENSO'));
      if (!permitido) {
        throw this.erro('TRANSICAO_INVALIDA', `evento de ${evento.tipo} nao permitido para paciente com status ${statusAtual}`);
      }
      if (evento.cet !== cetDoPaciente) {
        throw this.erro('TRANSICAO_INVALIDA', `paciente pertence a ${cetDoPaciente}, que fez a inclusao`);
      }
      if (evento.sequencia !== ultimo.sequencia + 1) {
        throw this.erro('TRANSICAO_INVALIDA', `sequencia esperada ${ultimo.sequencia + 1}, recebido ${evento.sequencia}`);
      }
      if (evento.dataOcorrencia < ultimo.dataOcorrencia) {
        throw this.erro('TRANSICAO_INVALIDA', 'dataOcorrencia anterior a do ultimo evento do paciente');
      }
    }

    // 5. Gera um txId simulado de 64 caracteres hexadecimais (padrao SHA-256 do Fabric)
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

    // 6. Salva no mapa de eventos
    this.eventosPorId.set(evento.idEventoOrigem, eventoGravado);

    const historico = this.eventosPorPaciente.get(evento.paciente) || [];
    historico.push(eventoGravado);
    this.eventosPorPaciente.set(evento.paciente, historico);

    return { txId, timestamp: gravadoEm };
  }

  // Status em que o paciente fica depois de cada tipo de evento (contrato, secao 1.3)
  private statusDepoisDe(tipo: TipoEvento): 'ATIVO' | 'SUSPENSO' | 'REMOVIDO' {
    if (tipo === 'SUSPENSAO') return 'SUSPENSO';
    if (tipo === 'REMOCAO') return 'REMOVIDO';
    return 'ATIVO'; // INCLUSAO e REATIVACAO
  }

  // Consulta a lista inteira numa data especifica simulando a funcao ListaNaData do Chaincode v1.4
  // Regra de Modelo v1.4:
  // - Entram na contagem de posicao apenas pacientes ATIVO na data consultada
  // - Posicoes calculadas deterministicamente POR ORGAO (1º de RIM, 1º de FIGADO, etc.)
  // - Ordem e pela dataInclusao (dataOcorrencia da INCLUSAO). Quem espera ha mais tempo fica na frente
  // - Desempate pelo idEventoOrigem da inclusao (garante unicidade estrita)
  // - Suspensos e Removidos recebem posicao: null
  // - Suporta filtro opcional por orgao
  public listaNaData(dataISO: string, orgaoFiltro?: string): {
    dataConsulta: string;
    orgaoFiltro?: string;
    totalPacientes: number;
    pacientes: EstadoPaciente[];
  } {
    const limite = dataISO.includes('T') ? dataISO : `${dataISO}T23:59:59.999Z`;

    interface PacienteProcessado {
      paciente: string;
      cet: string;
      orgao: TipoOrgao;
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
      let cet = eventosAteData[0].cet;
      let orgao: TipoOrgao = eventosAteData[0].orgao;

      for (const e of eventosAteData) {
        if (e.tipo === 'INCLUSAO') {
          status = 'ATIVO';
          dataInclusao = e.dataOcorrencia;
          idEventoInclusao = e.idEventoOrigem;
          cet = e.cet;
          orgao = e.orgao;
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
        cet,
        orgao,
        status,
        dataInclusao,
        idEventoInclusao,
        ultimoEvento,
        motivoRemocao,
        posicao: null,
      });
    }

    // 2. Separa os pacientes ATIVOS e calcula a posicao por tempo de espera DENTRO DE CADA ORGAO
    const ativos = processados.filter((p) => p.status === 'ATIVO');
    const ativosPorOrgao = new Map<string, PacienteProcessado[]>();
    for (const p of ativos) {
      const grupo = ativosPorOrgao.get(p.orgao) || [];
      grupo.push(p);
      ativosPorOrgao.set(p.orgao, grupo);
    }

    for (const [_, grupo] of ativosPorOrgao) {
      grupo.sort((a, b) => {
        const compData = a.dataInclusao.localeCompare(b.dataInclusao);
        if (compData !== 0) return compData;
        return a.idEventoInclusao.localeCompare(b.idEventoInclusao);
      });
      grupo.forEach((p, idx) => {
        p.posicao = idx + 1;
      });
    }

    // 3. Separa suspensos e removidos
    const suspensos = processados.filter((p) => p.status === 'SUSPENSO');
    suspensos.sort((a, b) => a.dataInclusao.localeCompare(b.dataInclusao));

    const removidos = processados.filter((p) => p.status === 'REMOVIDO');
    removidos.sort((a, b) => a.dataInclusao.localeCompare(b.dataInclusao));

    // Junta na lista final: Ativos primeiro por orgao e posicao, depois Suspensos, depois Removidos
    let listaFinal = [...ativos, ...suspensos, ...removidos].map((p) => ({
      paciente: p.paciente,
      cet: p.cet,
      orgao: p.orgao,
      status: p.status,
      posicao: p.posicao,
      motivoRemocao: p.motivoRemocao,
      ultimoEvento: p.ultimoEvento,
      dataInclusao: p.dataInclusao,
    }));

    if (orgaoFiltro) {
      listaFinal = listaFinal.filter((p) => p.orgao === orgaoFiltro);
    }

    return {
      dataConsulta: dataISO,
      ...(orgaoFiltro ? { orgaoFiltro } : {}),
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
    const orgao = eventosFiltrados[0].orgao;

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
      orgao,
      statusNaData,
      posicaoNaData,
      motivoRemocao,
      dataInclusao,
      eventos: eventosFiltrados,
    };
  }

  // Lista as CETs configuradas simulando a funcao ListarCets do chaincode
  public listarCets() {
    return config.fabric.cets.map((c) => ({
      mspId: c.mspId,
      sigla: c.nome,
      ativa: true,
      atualizadoEm: this.iniciadoEm,
    }));
  }

  // Metodo util para testes: limpa a memoria
  public limpar() {
    this.eventosPorId.clear();
    this.eventosPorPaciente.clear();
  }
}

// Instancia singleton do chaincode em memoria para testes/desenvolvimento
export const fabricTestes = new FabricTestes();

// Aliases para retrocompatibilidade
export { FabricTestes as FabricFalso, fabricTestes as fabricFalso };
