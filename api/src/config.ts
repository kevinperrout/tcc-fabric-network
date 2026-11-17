import dotenv from 'dotenv';
import os from 'os';
import path from 'path';

// Carrega as variaveis do arquivo .env
dotenv.config({ path: path.resolve(__dirname, '../.env') });

// Dados de uma organizacao da rede Fabric que a API usa para se conectar.
// Cada organizacao tem o seu peer e o seu usuario (User1), com certificado e chave proprios.
export interface OrganizacaoFabric {
  nome: string;      // sigla/nome usado no TCC (CET-RJ, CET-SP, CET-MG, SNT)
  mspId: string;     // identificador da organizacao dentro do Fabric (CetRjMSP, CetSpMSP, CetMgMSP, SntMSP)
  dominio: string;   // nome/pasta da organizacao nos certificados (cetrj, cetsp, cetmg, snt)
  endpoint: string;  // endereco do peer (host:porta)
}

// Configuracao de uma CET na API: alem dos dados do peer no Fabric, traz o token Bearer aceito no POST /eventos.
export interface CetConfig extends OrganizacaoFabric {
  token: string;
}

const FORMATO_CET = /^CET-[A-Z]{2}$/;

export function parsearCets(jsonTexto: string): CetConfig[] {
  let bruto: unknown;
  try {
    bruto = JSON.parse(jsonTexto);
  } catch {
    throw new Error('Variavel de ambiente CETS nao e um JSON valido');
  }
  if (!Array.isArray(bruto) || bruto.length === 0) {
    throw new Error('Variavel de ambiente CETS deve ser um array JSON nao vazio');
  }

  return bruto.map((item: any, idx: number) => {
    const sigla = typeof item?.sigla === 'string' ? item.sigla : item?.nome;
    if (typeof sigla !== 'string' || !FORMATO_CET.test(sigla)) {
      throw new Error(`CETS[${idx}]: campo sigla/nome invalido (esperado CET-UF)`);
    }
    for (const campo of ['mspId', 'dominio', 'endpoint', 'token'] as const) {
      if (typeof item?.[campo] !== 'string' || item[campo].trim() === '') {
        throw new Error(`CETS[${idx}] (${sigla}): campo '${campo}' obrigatorio`);
      }
    }
    return {
      nome: sigla,
      mspId: item.mspId.trim(),
      dominio: item.dominio.trim(),
      endpoint: item.endpoint.trim(),
      token: item.token.trim(),
    };
  });
}

function carregarCets(usarFabricTestes: boolean): CetConfig[] {
  const cetsEnv = process.env.CETS?.trim();
  if (cetsEnv) {
    return parsearCets(cetsEnv);
  }

  const tokenRj = process.env.TOKEN_CET_RJ?.trim() || (usarFabricTestes ? 'token-cet-rj-secreto-dev' : '');
  const tokenSp = process.env.TOKEN_CET_SP?.trim() || (usarFabricTestes ? 'token-cet-sp-secreto-dev' : '');

  const lista: CetConfig[] = [];
  if (tokenRj) {
    lista.push({
      nome: 'CET-RJ',
      mspId: process.env.MSP_ID_RJ || 'CetRjMSP',
      dominio: process.env.DOMINIO_RJ || 'cetrj',
      endpoint: process.env.PEER_ENDPOINT_RJ || 'localhost:7051',
      token: tokenRj,
    });
  }
  if (tokenSp) {
    lista.push({
      nome: 'CET-SP',
      mspId: process.env.MSP_ID_SP || 'CetSpMSP',
      dominio: process.env.DOMINIO_SP || 'cetsp',
      endpoint: process.env.PEER_ENDPOINT_SP || 'localhost:9051',
      token: tokenSp,
    });
  }
  return lista;
}

const usarFabricTestes =
  process.env.USAR_FABRIC_TESTES === 'false' || process.env.USAR_FABRIC_FALSO === 'false' ? false : true;

export const config = {
  // Porta HTTP onde o servidor Express vai escutar
  porta: Number(process.env.PORT) || 3000,

  // Flag que define se usamos o chaincode em memoria para testes ou a rede Fabric
  usarFabricTestes,
  get usarFabricFalso() { return this.usarFabricTestes; },

  // Configuracoes da conexao com a rede Hyperledger Fabric (Fase 2)
  fabric: {
    canal: process.env.CANAL_FABRIC || 'lista-espera',
    chaincode: process.env.CHAINCODE_NOME || 'movimentacao',

    // Pasta "organizacoes" do projeto na rede Fabric (gerada por rede/projeto/1-organizacoes.sh).
    // Por padrao fica em ~/projetos/lista-espera/organizacoes. Essa pasta NUNCA vai para o Git.
    pastaOrganizacoes:
      process.env.FABRIC_ORGANIZACOES_DIR ||
      path.join(os.homedir(), 'projetos/lista-espera/organizacoes'),

    // Quem grava: lista dinamica de CETs configuradas via CETS (JSON) ou TOKEN_CET_* no .env
    cets: carregarCets(usarFabricTestes),

    // Quem consulta: o SNT, pelo peer dele (as leituras do portal saem do ledger do SNT)
    snt: {
      nome: 'SNT',
      mspId: process.env.MSP_ID_SNT || 'SntMSP',
      dominio: process.env.DOMINIO_SNT || 'snt',
      endpoint: process.env.PEER_ENDPOINT_SNT || 'localhost:11051',
    } as OrganizacaoFabric,
  },

  // Endereco do configtxlator, a ferramenta oficial do Fabric que transforma os bytes
  // de um bloco em JSON. Usado pelas rotas /fabric (botao "Ver na blockchain").
  configtxlatorUrl: process.env.CONFIGTXLATOR_URL || 'http://localhost:7059',
};
