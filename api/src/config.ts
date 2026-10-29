import dotenv from 'dotenv';
import path from 'path';

// Carrega as variaveis do arquivo .env
dotenv.config({ path: path.resolve(__dirname, '../.env') });

// Dados de uma organizacao da rede Fabric que a API usa para se conectar.
// Cada organizacao tem o seu peer e o seu usuario (User1), com certificado e chave proprios.
export interface OrganizacaoFabric {
  nome: string;      // nome usado no TCC (CET-RJ, CET-SP, SNT)
  mspId: string;     // identificador da organizacao dentro do Fabric (Org1MSP...)
  dominio: string;   // dominio dos certificados (org1.example.com...)
  endpoint: string;  // endereco do peer (host:porta)
}

export const config = {
  // Porta HTTP onde o servidor Express vai escutar
  porta: Number(process.env.PORT) || 3000,

  // Flag que define se usamos o chaincode em memoria para testes ou a rede Fabric
  usarFabricTestes: process.env.USAR_FABRIC_TESTES === 'false' || process.env.USAR_FABRIC_FALSO === 'false' ? false : true,
  get usarFabricFalso() { return this.usarFabricTestes; },

  // Tokens simples para autenticar cada Central Estadual de Transplantes
  tokenCetRj: process.env.TOKEN_CET_RJ || 'token-cet-rj-secreto-dev',
  tokenCetSp: process.env.TOKEN_CET_SP || 'token-cet-sp-secreto-dev',

  // Configuracoes da conexao com a rede Hyperledger Fabric (Fase 2)
  fabric: {
    canal: process.env.CANAL_FABRIC || 'lista-espera',
    chaincode: process.env.CHAINCODE_NOME || 'movimentacao',

    // Pasta "organizations" da test-network, onde ficam os certificados e as chaves.
    // Por padrao e a do fabric-samples ao lado do repositorio (~/tcc2/fabric-samples).
    // Essa pasta NUNCA vai para o Git.
    pastaOrganizacoes:
      process.env.FABRIC_ORGANIZACOES_DIR ||
      path.resolve(__dirname, '../../../fabric-samples/test-network/organizations'),

    // Quem grava: cada CET assina com o proprio usuario, pelo proprio peer
    rj: {
      nome: 'CET-RJ',
      mspId: process.env.MSP_ID_RJ || 'Org1MSP',
      dominio: process.env.DOMINIO_RJ || 'org1.example.com',
      endpoint: process.env.PEER_ENDPOINT_RJ || 'localhost:7051',
    } as OrganizacaoFabric,
    sp: {
      nome: 'CET-SP',
      mspId: process.env.MSP_ID_SP || 'Org2MSP',
      dominio: process.env.DOMINIO_SP || 'org2.example.com',
      endpoint: process.env.PEER_ENDPOINT_SP || 'localhost:9051',
    } as OrganizacaoFabric,

    // Quem consulta: o SNT, pelo peer dele (as leituras do portal saem do ledger do SNT)
    snt: {
      nome: 'SNT',
      mspId: process.env.MSP_ID_SNT || 'Org3MSP',
      dominio: process.env.DOMINIO_SNT || 'org3.example.com',
      endpoint: process.env.PEER_ENDPOINT_SNT || 'localhost:11051',
    } as OrganizacaoFabric,
  },

  // Endereco do configtxlator, a ferramenta oficial do Fabric que transforma os bytes
  // de um bloco em JSON. Usado pelas rotas /fabric (botao "Ver na blockchain").
  configtxlatorUrl: process.env.CONFIGTXLATOR_URL || 'http://localhost:7059',
};
