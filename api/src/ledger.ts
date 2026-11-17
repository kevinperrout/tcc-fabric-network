// Escolhe onde a API grava e consulta as movimentacoes:
//   - USAR_FABRIC_TESTES=true  -> chaincode em memoria para testes (fabricTestes.ts)
//   - USAR_FABRIC_TESTES=false -> rede Hyperledger Fabric (fabric.ts)
// As duas opcoes seguem as mesmas regras e os mesmos codigos de erro (contrato v1.5),
// entao as rotas nao precisam saber qual esta sendo usada.

import { config } from './config';
import { fabricTestes } from './fabricTestes';
import { fabric } from './fabric';
import { Evento } from './validacao';

export interface CadastroCet {
  mspId: string;
  sigla: string;
  ativa: boolean;
  atualizadoEm: string;
}

export interface Ledger {
  registrarMovimentacao(evento: Evento, cetAutenticada: string): Promise<{ txId: string; timestamp: string }>;
  linhaDoTempo(pseudonimo: string, dataLimiteISO?: string): Promise<any | null>;
  listaNaData(dataISO: string, orgaoFiltro?: string): Promise<any>;
  listarCets(): Promise<CadastroCet[]>;
}

// O fabricTestes responde na hora; aqui so deixamos as respostas no mesmo formato (Promise)
const ledgerTestes: Ledger = {
  registrarMovimentacao: async (evento, cet) => fabricTestes.registrarMovimentacao(evento, cet),
  linhaDoTempo: async (pseudonimo, data) => fabricTestes.linhaDoTempo(pseudonimo, data),
  listaNaData: async (data, orgaoFiltro) => fabricTestes.listaNaData(data, orgaoFiltro),
  listarCets: async () => fabricTestes.listarCets(),
};

export const ledgerFalso = ledgerTestes;
export const ledger: Ledger = config.usarFabricTestes ? ledgerTestes : fabric;
