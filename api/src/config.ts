import dotenv from 'dotenv';
import path from 'path';

// Carrega as variaveis do arquivo .env
dotenv.config({ path: path.resolve(__dirname, '../.env') });

export const config = {
  // Porta HTTP onde o servidor Express vai escutar
  porta: Number(process.env.PORT) || 3000,

  // Flag que define se usamos o chaincode em memoria ou a rede Fabric real
  usarFabricFalso: process.env.USAR_FABRIC_FALSO !== 'false',

  // Tokens simples para autenticar cada Central Estadual de Transplantes
  tokenCetRj: process.env.TOKEN_CET_RJ || 'token-cet-rj-secreto-dev',
  tokenCetSp: process.env.TOKEN_CET_SP || 'token-cet-sp-secreto-dev',

  // Configuracoes da conexao com a rede Hyperledger Fabric (Fase 2)
  fabric: {
    canal: process.env.CANAL_FABRIC || 'lista-espera',
    chaincode: process.env.CHAINCODE_NOME || 'movimentacao',
    peerRj: process.env.PEER_ENDPOINT_RJ || 'localhost:7051',
    peerSp: process.env.PEER_ENDPOINT_SP || 'localhost:9051',
    mspRj: process.env.MSP_ID_RJ || 'Org1MSP',
    mspSp: process.env.MSP_ID_SP || 'Org2MSP',
  },
};
