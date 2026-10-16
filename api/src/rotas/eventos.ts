import { Router, Request, Response } from 'express';
import { config } from '../config';
import { validarEvento } from '../validacao';
import { fabricFalso } from '../fabricFalso';

export const rotasEventos = Router();

// Middleware simples para descobrir qual CET esta chamando com base no token do cabecalho
function identificarCet(req: Request): 'CET-RJ' | 'CET-SP' | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }

  const token = authHeader.substring(7).trim();
  if (token === config.tokenCetRj) return 'CET-RJ';
  if (token === config.tokenCetSp) return 'CET-SP';

  return null;
}

// POST /eventos - Recebe uma nova movimentacao do SNT e grava no ledger
rotasEventos.post('/eventos', async (req: Request, res: Response): Promise<void> => {
  // 1. Autenticacao por token Bearer
  const cetIdentificada = identificarCet(req);
  if (!cetIdentificada) {
    res.status(401).json({
      erro: 'Nao autorizado',
      mensagem: 'Token Bearer ausente ou invalido no cabecalho Authorization',
    });
    return;
  }

  // 2. Validacao do formato do evento (regras do docs/contrato.md)
  const problemas = validarEvento(req.body);
  if (problemas.length > 0) {
    res.status(400).json({
      erro: 'Evento com formato invalido',
      detalhes: problemas,
    });
    return;
  }

  // Normaliza dataOcorrencia para o padrao canonico ISO 8601 UTC com milissegundos (.sssZ)
  // garantindo ordenacao deterministica em consultas ricas de texto no CouchDB (Contrato v1.1)
  const evento = {
    ...req.body,
    dataOcorrencia: new Date(req.body.dataOcorrencia).toISOString(),
  };

  try {
    // 3. Gravacao no ledger (usa o chaincode falso na Fase 1 ou o Fabric real na Fase 2)
    let resultado: { txId: string; timestamp: string };

    if (config.usarFabricFalso) {
      resultado = fabricFalso.registrarMovimentacao(evento, cetIdentificada);
    } else {
      // Chamada real ao Fabric sera conectada na Fase 2
      throw new Error('Conexao com rede Fabric real ainda nao configurada');
    }

    // 4. Resposta 201 Created com o txId gerado
    res.status(201).json({
      status: 'GRAVADO',
      txId: resultado.txId,
      idEventoOrigem: evento.idEventoOrigem,
      cet: cetIdentificada,
      timestamp: resultado.timestamp,
    });
  } catch (erro: any) {
    // Tratamento de erros de negocio do ledger
    if (erro.codigo === 'EVENTO_DUPLICADO') {
      res.status(409).json({
        erro: 'Conflito / Evento duplicado',
        mensagem: erro.message,
        idEventoOrigem: evento.idEventoOrigem,
      });
      return;
    }

    if (erro.codigo === 'CET_NAO_AUTORIZADA') {
      res.status(403).json({
        erro: 'Acesso proibido',
        mensagem: erro.message,
      });
      return;
    }

    // Erros inesperados ou indisponibilidade
    res.status(503).json({
      erro: 'Servico indisponivel ou falha na gravacao',
      mensagem: erro.message || 'Erro desconhecido ao processar evento',
    });
  }
});
