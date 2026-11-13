'use strict';
// Chaincode de exemplo: guarda um texto com um nome (chave) e lê de volta.
const { Contract } = require('fabric-contract-api');

class Registro extends Contract {
  // Grava o texto na chave e diz qual organização assinou.
  async Gravar(ctx, chave, texto) {
    await ctx.stub.putState(chave, Buffer.from(texto));
    return `gravado por ${ctx.clientIdentity.getMSPID()}`;
  }

  // Lê o texto guardado na chave.
  async Ler(ctx, chave) {
    const valor = await ctx.stub.getState(chave);
    if (!valor || valor.length === 0) {
      throw new Error(`a chave ${chave} não existe`);
    }
    return valor.toString();
  }
}

module.exports.contracts = [Registro];
