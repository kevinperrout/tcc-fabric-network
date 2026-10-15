import { EventoSimulado } from './cenarios';

export interface RespostaEnvio {
  sucesso: boolean;
  statusHttp: number;
  txId?: string;
  duplicado?: boolean;
  erro?: string;
  tentativas: number;
}

export interface ConfigCliente {
  apiUrl: string;
  tokenCetRj: string;
  tokenCetSp: string;
  maxTentativas?: number;
}

// Envia um evento individual para a API com politicas de retry e tratamento de falhas (Tarefa 7)
export async function enviarEventoParaApi(
  evento: EventoSimulado,
  config: ConfigCliente
): Promise<RespostaEnvio> {
  const maxTentativas = config.maxTentativas ?? 3;
  const token = evento.cet === 'CET-RJ' ? config.tokenCetRj : config.tokenCetSp;

  let ultimaMensagemErro = '';

  for (let tentativa = 1; tentativa <= maxTentativas; tentativa++) {
    try {
      const resposta = await fetch(`${config.apiUrl}/eventos`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(evento),
      });

      const corpo: any = await resposta.json().catch(() => ({}));

      // Sucesso na gravacao (201 Created)
      if (resposta.status === 201) {
        return {
          sucesso: true,
          statusHttp: 201,
          txId: corpo.txId,
          tentativas: tentativa,
        };
      }

      // Evento ja gravado anteriormente (409 Conflict - Idempotencia)
      // Se reenviarmos o mesmo evento, o ledger recusa duplicata e consideramos sucesso idempotente
      if (resposta.status === 409) {
        return {
          sucesso: true,
          statusHttp: 409,
          duplicado: true,
          tentativas: tentativa,
        };
      }

      // Se for erro de rede ou servico temporariamente fora do ar (503), tenta novamente
      if (resposta.status === 503 || resposta.status === 502) {
        ultimaMensagemErro = `Servico indisponivel (${resposta.status}): ${corpo.mensagem || ''}`;
        if (tentativa < maxTentativas) {
          await new Promise((r) => setTimeout(r, 500 * tentativa));
          continue;
        }
      }

      // Erros definitivos (400 formato invalido, 401/403 autenticacao)
      return {
        sucesso: false,
        statusHttp: resposta.status,
        erro: corpo.mensagem || corpo.erro || `Erro HTTP ${resposta.status}`,
        tentativas: tentativa,
      };
    } catch (err: any) {
      // Falha de conexao de rede
      ultimaMensagemErro = err.message || 'Falha de conexao com a API';
      if (tentativa < maxTentativas) {
        await new Promise((r) => setTimeout(r, 500 * tentativa));
        continue;
      }
    }
  }

  return {
    sucesso: false,
    statusHttp: 0,
    erro: `Falha apos ${maxTentativas} tentativas. Ultimo erro: ${ultimaMensagemErro}`,
    tentativas: maxTentativas,
  };
}
