// Ponto de entrada do chaincode: diz ao Fabric quais contratos este pacote tem.
import { MovimentacaoContrato } from './movimentacao';

export { MovimentacaoContrato } from './movimentacao';

export const contracts: any[] = [MovimentacaoContrato];
