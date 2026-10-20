import { Router, Request, Response } from 'express';
import { config } from '../config';
import { fabricReal } from '../fabricReal';
import { decodificar, TipoProtobuf } from '../configtxlator';

// Rotas do botao "Ver na blockchain" do portal.
//
// Elas mostram uma transacao ou um bloco do jeito que estao guardados no ledger do peer do SNT:
//   1. a API pede os bytes ao peer pelo qscc (consulta de sistema que ja vem em todo peer);
//   2. o configtxlator (ferramenta oficial do Fabric) transforma os bytes em JSON;
//   3. a API devolve esse JSON sem mudar nada.
// As rotas ".../bruto" devolvem os bytes originais, para qualquer pessoa conferir sozinha:
//   configtxlator proto_decode --type common.Block --input bloco.pb
//
// Num Fabric permissionado o navegador nao consegue falar direto com o peer (o peer so aceita
// gRPC com uma identidade assinada pela CA de uma organizacao do canal). Por isso a API, com a
// identidade do SNT, faz esse papel de "porta" e so repassa o que o peer devolveu.

export const rotasBlockchain = Router();

const FORMATO_TX_ID = /^[0-9a-f]{64}$/; // o txId do Fabric e um SHA-256 em hexadecimal
const FORMATO_NUMERO = /^[0-9]{1,18}$/;

// Envia a resposta de erro com o HTTP certo
function responderErro(res: Response, erro: any): void {
  if (erro.codigo === 'NAO_ENCONTRADO') {
    res.status(404).json({ erro: 'Nao encontrado no ledger', mensagem: erro.message });
  } else if (erro.codigo === 'REDE_INDISPONIVEL') {
    res.status(503).json({ erro: 'Rede Fabric indisponivel', mensagem: erro.message });
  } else {
    res.status(500).json({ erro: 'Erro ao consultar o ledger', mensagem: erro.message });
  }
}

// Busca os bytes no peer e responde com o JSON do configtxlator (ou com os bytes, se bruto=true)
async function responder(
  res: Response,
  buscarBytes: () => Promise<Uint8Array>,
  tipo: TipoProtobuf,
  nomeDoArquivo: string,
  bruto: boolean
): Promise<void> {
  try {
    const bytes = await buscarBytes();
    if (bruto) {
      res.setHeader('Content-Type', 'application/octet-stream');
      res.setHeader('Content-Disposition', `attachment; filename="${nomeDoArquivo}"`);
      res.send(Buffer.from(bytes));
      return;
    }
    const json = await decodificar(tipo, bytes);
    res.type('application/json').send(json);
  } catch (erro: any) {
    responderErro(res, erro);
  }
}

// Estas rotas so funcionam com a rede real. Com o chaincode falso nao existe bloco para mostrar.
rotasBlockchain.use('/fabric', (req: Request, res: Response, next) => {
  if (config.usarFabricFalso) {
    res.status(503).json({
      erro: 'Disponivel apenas com a rede Fabric real',
      mensagem: 'A API esta usando o chaincode falso em memoria (USAR_FABRIC_FALSO=true)',
    });
    return;
  }
  next();
});

// Confere o txId antes de perguntar ao peer
function txIdValido(req: Request, res: Response): string | null {
  const { txId } = req.params;
  if (!FORMATO_TX_ID.test(txId)) {
    res.status(400).json({ erro: 'txId invalido', mensagem: 'O txId deve ter 64 caracteres hexadecimais minusculos' });
    return null;
  }
  return txId;
}

function numeroValido(req: Request, res: Response): string | null {
  const { numero } = req.params;
  if (!FORMATO_NUMERO.test(numero)) {
    res.status(400).json({ erro: 'Numero de bloco invalido', mensagem: 'Use um numero inteiro, por exemplo /fabric/blocos/9' });
    return null;
  }
  return numero;
}

// GET /fabric/transacoes/:txId
// A transacao como o peer guardou: o envelope assinado (proposta, endossos dos peers, leituras
// e escritas) e o "validationCode" (0 = VALID; outro numero = transacao invalida, nao gravou nada).
rotasBlockchain.get('/fabric/transacoes/:txId', async (req, res) => {
  const txId = txIdValido(req, res);
  if (!txId) return;
  await responder(res, () => fabricReal.transacaoPorId(txId), 'protos.ProcessedTransaction', `transacao-${txId}.pb`, false);
});

// GET /fabric/transacoes/:txId/bruto -> bytes originais da transacao (download)
rotasBlockchain.get('/fabric/transacoes/:txId/bruto', async (req, res) => {
  const txId = txIdValido(req, res);
  if (!txId) return;
  await responder(res, () => fabricReal.transacaoPorId(txId), 'protos.ProcessedTransaction', `transacao-${txId}.pb`, true);
});

// GET /fabric/transacoes/:txId/bloco -> o bloco inteiro onde a transacao esta
rotasBlockchain.get('/fabric/transacoes/:txId/bloco', async (req, res) => {
  const txId = txIdValido(req, res);
  if (!txId) return;
  await responder(res, () => fabricReal.blocoDaTransacao(txId), 'common.Block', `bloco-da-transacao-${txId}.pb`, false);
});

// GET /fabric/blocos/:numero -> um bloco pelo numero (cabecalho com previous_hash e data_hash,
// transacoes e metadados, entre eles o codigo de validacao de cada transacao)
rotasBlockchain.get('/fabric/blocos/:numero', async (req, res) => {
  const numero = numeroValido(req, res);
  if (!numero) return;
  await responder(res, () => fabricReal.blocoPorNumero(numero), 'common.Block', `bloco-${numero}.pb`, false);
});

// GET /fabric/blocos/:numero/bruto -> bytes originais do bloco (download)
rotasBlockchain.get('/fabric/blocos/:numero/bruto', async (req, res) => {
  const numero = numeroValido(req, res);
  if (!numero) return;
  await responder(res, () => fabricReal.blocoPorNumero(numero), 'common.Block', `bloco-${numero}.pb`, true);
});

// GET /fabric/canal -> altura do canal (quantidade de blocos) e hash do ultimo bloco
rotasBlockchain.get('/fabric/canal', async (req, res) => {
  await responder(res, () => fabricReal.infoDoCanal(), 'common.BlockchainInfo', 'canal.pb', false);
});
