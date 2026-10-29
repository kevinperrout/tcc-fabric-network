// Escolhe onde a API grava e consulta as movimentacoes:
//   - USAR_FABRIC_FALSO=true  -> chaincode falso em memoria (fabricFalso.ts), para desenvolver sem a rede
//   - USAR_FABRIC_FALSO=false -> rede Hyperledger Fabric real (fabricReal.ts)
// As duas opcoes seguem as mesmas regras e os mesmos codigos de erro (contrato v1.3),
// entao as rotas nao precisam saber qual esta sendo usada.

import { config } from './config';
import { fabricFalso } from './fabricFalso';
import { fabricReal } from './fabricReal';
import { Evento } from './validacao';

export interface Ledger {
  registrarMovimentacao(evento: Evento, cetAutenticada: string): Promise<{ txId: string; timestamp: string }>;
  linhaDoTempo(pseudonimo: string, dataLimiteISO?: string): Promise<any | null>;
  listaNaData(dataISO: string, orgaoFiltro?: string): Promise<any>;
}

// O fabricFalso responde na hora; aqui so deixamos as respostas no mesmo formato (Promise)
const ledgerFalso: Ledger = {
  registrarMovimentacao: async (evento, cet) => fabricFalso.registrarMovimentacao(evento, cet),
  linhaDoTempo: async (pseudonimo, data) => fabricFalso.linhaDoTempo(pseudonimo, data),
  listaNaData: async (data, orgaoFiltro) => fabricFalso.listaNaData(data, orgaoFiltro),
};

export const ledger: Ledger = config.usarFabricFalso ? ledgerFalso : fabricReal;
