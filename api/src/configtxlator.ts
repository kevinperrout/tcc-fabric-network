// Conversa com o configtxlator, ferramenta oficial do Hyperledger Fabric.
//
// O peer guarda blocos e transacoes em bytes (formato protobuf). O configtxlator conhece
// todas as definicoes oficiais desses formatos e transforma os bytes em JSON.
// Ele roda como um servico separado (imagem hyperledger/fabric-tools, comando
// "configtxlator start"), e a API so repassa os bytes para ele: o JSON que aparece no
// navegador e o que a propria ferramenta do Fabric gerou, sem nada montado por nos.
//
// E o mesmo que rodar no terminal:  configtxlator proto_decode --type common.Block --input bloco.pb

import { config } from './config';

// Tipos de mensagem que usamos (nome oficial no Fabric)
export type TipoProtobuf = 'common.Block' | 'protos.ProcessedTransaction' | 'common.BlockchainInfo';

export async function decodificar(tipo: TipoProtobuf, bytes: Uint8Array): Promise<string> {
  let resposta: Response;
  try {
    resposta = await fetch(`${config.configtxlatorUrl}/protolator/decode/${tipo}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: Buffer.from(bytes),
    });
  } catch (erro: any) {
    const e: any = new Error(`configtxlator nao respondeu em ${config.configtxlatorUrl}: ${erro.message}`);
    e.codigo = 'REDE_INDISPONIVEL';
    throw e;
  }
  const texto = await resposta.text();
  if (!resposta.ok) {
    const e: any = new Error(`configtxlator recusou os bytes (${resposta.status}): ${texto}`);
    e.codigo = 'ERRO_FABRIC';
    throw e;
  }
  return texto;
}
