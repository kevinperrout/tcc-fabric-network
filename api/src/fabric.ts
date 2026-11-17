// Ligacao da API com a rede Hyperledger Fabric real (Fase 2).
//
// Usamos a biblioteca oficial @hyperledger/fabric-gateway. Ela conversa com um peer
// (o "gateway") por gRPC com TLS. Esse peer cuida do resto: descobre quais peers precisam
// endossar, junta as respostas, manda a transacao para o orderer e avisa quando ela entrou
// num bloco.
//
// Quem assina o que:
//   - gravacao de uma movimentacao: o usuario da CET dona do token (CET-RJ = CetRjMSP, CET-SP = CetSpMSP),
//     pelo peer da propria CET. Pedimos o endosso da CET e do SNT, que e o que a politica exige:
//     AND('SntMSP.peer', OR('CetRjMSP.peer','CetSpMSP.peer')).
//   - consultas (portal): o usuario do SNT (SntMSP), pelo peer do SNT. Assim o que o portal mostra
//     sai do ledger guardado pelo SNT.
//
// Os certificados e as chaves ficam na pasta "organizacoes" do projeto (gerada em rede/), fora do Git.

import * as grpc from '@grpc/grpc-js';
import { connect, Contract, Gateway, Network, signers, StatusCode } from '@hyperledger/fabric-gateway';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { config, OrganizacaoFabric } from './config';
import { Evento } from './validacao';

// Codigos de erro que o chaincode coloca no comeco da mensagem (contrato v1.3, secao 3.2)
const CODIGOS_DO_CHAINCODE = ['DADOS_INVALIDOS', 'CET_NAO_AUTORIZADA', 'EVENTO_DUPLICADO', 'TRANSICAO_INVALIDA'];

// Codigos do gRPC que indicam que o peer nao respondeu (rede fora do ar ou lenta)
const GRPC_INDISPONIVEL = 14; // UNAVAILABLE
const GRPC_TEMPO_ESGOTADO = 4; // DEADLINE_EXCEEDED

// Erro com o campo "codigo", no mesmo formato do fabricTestes. As rotas escolhem o HTTP por ele.
export interface ErroLedger extends Error {
  codigo: string;
}

function novoErro(codigo: string, mensagem: string): ErroLedger {
  const e = new Error(mensagem) as ErroLedger;
  e.codigo = codigo;
  return e;
}

// Transforma um erro do Fabric num ErroLedger.
// Quando o chaincode recusa um evento, o peer devolve algo como
//   "chaincode response 500, TRANSICAO_INVALIDA: REMOCAO nao permitido..."
// dentro da lista "details" do erro. Procuramos o codigo nessa lista e na mensagem principal.
export function traduzirErro(erro: any): ErroLedger {
  if (erro && typeof erro.codigo === 'string') return erro; // ja traduzido

  const textos: string[] = [String(erro?.message ?? erro)];
  if (Array.isArray(erro?.details)) {
    for (const detalhe of erro.details) textos.push(String(detalhe?.message ?? ''));
  }

  for (const codigo of CODIGOS_DO_CHAINCODE) {
    for (const texto of textos) {
      const inicio = texto.indexOf(`${codigo}:`);
      if (inicio >= 0) return novoErro(codigo, texto.substring(inicio));
    }
  }

  if (erro?.code === GRPC_INDISPONIVEL || erro?.code === GRPC_TEMPO_ESGOTADO) {
    return novoErro('REDE_INDISPONIVEL', `o peer nao respondeu: ${textos.join(' | ')}`);
  }

  return novoErro('ERRO_FABRIC', textos.filter((t) => t).join(' | '));
}

// Nome do codigo de validacao de uma transacao (0 = VALID, 10 = ENDORSEMENT_POLICY_FAILURE...)
export function nomeDoStatus(codigo: number): string {
  const nome = Object.entries(StatusCode).find(([, valor]) => valor === codigo);
  return nome ? nome[0] : `codigo ${codigo}`;
}

// ---------------------------------------------------------------------------
// Conexoes com os peers (uma por organizacao, criada na primeira vez que for usada)
// ---------------------------------------------------------------------------
interface Conexao {
  cliente: grpc.Client;
  gateway: Gateway;
  rede: Network;
}

const conexoes = new Map<string, Conexao>();

// Le o unico arquivo de uma pasta (signcerts tem o certificado, keystore tem a chave privada).
// O nome do arquivo muda conforme a rede foi criada (CA ou cryptogen), por isso lemos a pasta.
function lerArquivoDaPasta(pasta: string, oQueE: string): Buffer {
  if (!fs.existsSync(pasta)) {
    throw novoErro(
      'REDE_INDISPONIVEL',
      `${oQueE} nao encontrado em ${pasta}. Confira FABRIC_ORGANIZACOES_DIR e se a rede esta no ar.`
    );
  }
  const arquivos = fs.readdirSync(pasta).filter((nome) => !nome.startsWith('.'));
  if (arquivos.length === 0) throw novoErro('REDE_INDISPONIVEL', `${oQueE} nao encontrado em ${pasta}.`);
  return fs.readFileSync(path.join(pasta, arquivos[0]));
}

function conectar(org: OrganizacaoFabric): Conexao {
  const existente = conexoes.get(org.mspId);
  if (existente) return existente;

  // Caminhos dentro da pasta "organizacoes" do projeto (gerada por rede/projeto/1-organizacoes.sh)
  const pastaOrg = path.join(config.fabric.pastaOrganizacoes, org.dominio);
  const pastaMsp = path.join(pastaOrg, 'usuarios', `User1@${org.dominio}`, 'msp');

  // Identidade: certificado X.509 do usuario (diz quem assina e de qual organizacao)
  const certificado = lerArquivoDaPasta(path.join(pastaMsp, 'signcerts'), `Certificado do User1 da ${org.nome}`);
  // Chave privada: usada para assinar as propostas e transacoes
  const chave = lerArquivoDaPasta(path.join(pastaMsp, 'keystore'), `Chave privada do User1 da ${org.nome}`);
  // Certificado da CA de TLS do peer da organizacao: serve para confiar no peer na conexao segura
  const caTls = fs.readFileSync(path.join(pastaOrg, 'peers', `peer0.${org.dominio}`, 'tls', 'ca.crt'));

  // Conexao gRPC com TLS. O certificado TLS do peer foi emitido para o nome peer0.<dominio>,
  // entao avisamos esse nome mesmo quando conectamos por "localhost".
  const cliente = new grpc.Client(org.endpoint, grpc.credentials.createSsl(caTls), {
    'grpc.ssl_target_name_override': `peer0.${org.dominio}`,
  });

  const gateway = connect({
    client: cliente,
    identity: { mspId: org.mspId, credentials: certificado },
    signer: signers.newPrivateKeySigner(crypto.createPrivateKey(chave)),
    // Tempo maximo de espera de cada etapa
    evaluateOptions: () => ({ deadline: Date.now() + 5000 }), // consulta
    endorseOptions: () => ({ deadline: Date.now() + 15000 }), // endosso
    submitOptions: () => ({ deadline: Date.now() + 5000 }), // envio ao orderer
    commitStatusOptions: () => ({ deadline: Date.now() + 60000 }), // esperar entrar num bloco
  });

  const conexao = { cliente, gateway, rede: gateway.getNetwork(config.fabric.canal) };
  conexoes.set(org.mspId, conexao);
  return conexao;
}

function contrato(org: OrganizacaoFabric): Contract {
  return conectar(org).rede.getContract(config.fabric.chaincode);
}

const decodificador = new TextDecoder();

// ---------------------------------------------------------------------------
// Funcoes do chaincode "movimentacao" (mesma interface do fabricTestes)
// ---------------------------------------------------------------------------

// Grava uma movimentacao. A CET do token escolhe qual usuario assina.
async function registrarMovimentacao(
  evento: Evento,
  cetAutenticada: string
): Promise<{ txId: string; timestamp: string }> {
  const org = config.fabric.cets.find((c) => c.nome === cetAutenticada);
  if (!org) {
    throw novoErro('CET_NAO_AUTORIZADA', `CET ${cetAutenticada} nao configurada na API`);
  }
  try {
    // 1. Proposta: pede o endosso da CET e do SNT (o que a politica de endosso exige)
    const proposta = contrato(org).newProposal('RegistrarMovimentacao', {
      arguments: [JSON.stringify(evento)],
      endorsingOrganizations: [org.mspId, config.fabric.snt.mspId],
    });
    // 2. Endosso: os peers rodam o chaincode e assinam o resultado. Se o chaincode recusar
    //    (evento duplicado, transicao invalida...), o erro aparece aqui e nada vai para o bloco.
    const transacao = await proposta.endorse();
    const resposta = JSON.parse(decodificador.decode(transacao.getResult()));

    // 3. Envio ao orderer, que coloca a transacao num bloco
    const enviada = await transacao.submit();

    // 4. Espera o bloco ser validado pelo peer e confere o codigo de validacao.
    //    So "VALID" (0) grava no world state.
    const status = await enviada.getStatus();
    if (!status.successful) {
      throw novoErro(
        'TRANSACAO_INVALIDADA',
        `a transacao ${status.transactionId} entrou no bloco ${status.blockNumber} como ` +
          `${nomeDoStatus(status.code)} e nao gravou nada`
      );
    }
    return resposta;
  } catch (erro) {
    throw traduzirErro(erro);
  }
}

// Consulta (so leitura) feita pelo SNT, no peer do SNT. Nao gera transacao nem bloco.
async function consultarComoSnt(funcao: string, argumentos: string[]): Promise<any> {
  const snt = config.fabric.snt;
  try {
    const bytes = await contrato(snt).evaluate(funcao, {
      arguments: argumentos,
      endorsingOrganizations: [snt.mspId], // garante que quem responde e o peer do SNT
    });
    const texto = decodificador.decode(bytes).trim();
    return texto ? JSON.parse(texto) : null;
  } catch (erro) {
    throw traduzirErro(erro);
  }
}

async function linhaDoTempo(pseudonimo: string, dataLimiteISO?: string): Promise<any | null> {
  // No chaincode, data vazia ("") significa "sem limite de data"
  return consultarComoSnt('LinhaDoTempo', [pseudonimo, dataLimiteISO ?? '']);
}

async function listaNaData(dataISO: string, orgaoFiltro?: string): Promise<any> {
  // O chaincode devolve so o array de pacientes (contrato v1.4, secao 3.3).
  // A API envelopa no formato da rota GET /lista, igual ao fabricTestes.
  const args = orgaoFiltro ? [dataISO, orgaoFiltro] : [dataISO, ''];
  const pacientes = (await consultarComoSnt('ListaNaData', args)) ?? [];
  return {
    dataConsulta: dataISO,
    ...(orgaoFiltro ? { orgaoFiltro } : {}),
    totalPacientes: pacientes.length,
    pacientes,
  };
}

async function listarCets(): Promise<Array<{ mspId: string; sigla: string; ativa: boolean; atualizadoEm: string }>> {
  return (await consultarComoSnt('ListarCets', [])) ?? [];
}

// ---------------------------------------------------------------------------
// Consultas ao qscc (chaincode de sistema que ja vem em todo peer)
// Devolvem os bytes originais (protobuf) guardados no ledger do peer do SNT.
// ---------------------------------------------------------------------------
async function consultarQscc(funcao: string, ...argumentos: string[]): Promise<Uint8Array> {
  try {
    const qscc = conectar(config.fabric.snt).rede.getContract('qscc');
    return await qscc.evaluateTransaction(funcao, config.fabric.canal, ...argumentos);
  } catch (erro) {
    const traduzido = traduzirErro(erro);
    // O peer responde "not found" / "no such transaction" quando o id ou o numero nao existe
    if (traduzido.codigo === 'ERRO_FABRIC' && /not found|no such/i.test(traduzido.message)) {
      traduzido.codigo = 'NAO_ENCONTRADO';
    }
    throw traduzido;
  }
}

export const fabric = {
  registrarMovimentacao,
  linhaDoTempo,
  listaNaData,
  listarCets,
  // Transacao processada: o envelope assinado + o codigo de validacao
  transacaoPorId: (txId: string) => consultarQscc('GetTransactionByID', txId),
  // Bloco inteiro que contem a transacao
  blocoDaTransacao: (txId: string) => consultarQscc('GetBlockByTxID', txId),
  // Bloco pelo numero (0 = bloco de criacao do canal)
  blocoPorNumero: (numero: string) => consultarQscc('GetBlockByNumber', numero),
  // Altura do canal e hash do ultimo bloco
  infoDoCanal: () => consultarQscc('GetChainInfo'),
};

// Alias para retrocompatibilidade
export const fabricReal = fabric;
