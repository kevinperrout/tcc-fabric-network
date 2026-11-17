import { Router, Request, Response } from 'express';
import { ledger } from '../ledger';
import { validarDataConsulta, pseudonimoValido, orgaoValido, ORGAOS_VALIDOS } from '../validacao';

export const rotasConsultas = Router();

// GET /pacientes/:pseudonimo/historico?data=AAAA-MM-DD
// Consulta a linha do tempo e status do paciente ate uma determinada data
rotasConsultas.get(
  '/pacientes/:pseudonimo/historico',
  async (req: Request, res: Response): Promise<void> => {
    const { pseudonimo } = req.params;
    const dataLimite = req.query.data as string | undefined;

    // O pseudonimo precisa ter o formato do HMAC-SHA256 (64 caracteres hexadecimais)
    if (!pseudonimoValido(pseudonimo)) {
      res.status(400).json({
        erro: 'Pseudonimo invalido',
        mensagem: 'O pseudonimo deve ter 64 caracteres hexadecimais minusculos',
      });
      return;
    }

    // Usamos sempre a data normalizada (com milissegundos), para a comparacao de texto
    // com a dataOcorrencia gravada funcionar certo
    let dataNormalizada: string | undefined;
    if (dataLimite !== undefined) {
      const checagemData = validarDataConsulta(dataLimite);
      dataNormalizada = checagemData.normalizada;
      if (!checagemData.valida) {
        res.status(400).json({
          erro: 'Parametro data invalido',
          mensagem: 'O parametro data deve ser uma data valida no formato AAAA-MM-DD ou ISO 8601',
          exemplo: '/pacientes/' + pseudonimo + '/historico?data=2026-03-15',
        });
        return;
      }
    }

    try {
      // Na rede Fabric, quem responde e o peer do SNT (ver fabric.ts)
      const resultado = await ledger.linhaDoTempo(pseudonimo, dataNormalizada);

      if (!resultado) {
        res.status(404).json({
          erro: 'Paciente nao encontrado',
          mensagem: 'Nenhum registro localizado para este paciente até a data informada',
        });
        return;
      }

      res.status(200).json(resultado);
    } catch (erro: any) {
      // 503 quando o peer nao respondeu (rede fora do ar); 500 nos outros casos
      res.status(erro.codigo === 'REDE_INDISPONIVEL' ? 503 : 500).json({
        erro: 'Erro interno ao consultar historico',
        mensagem: erro.message,
      });
    }
  }
);

// GET /lista?data=AAAA-MM-DD&orgao=RIM
// Retorna a lista de transplantes reconstruida na data informada, com filtro opcional por orgao
rotasConsultas.get('/lista', async (req: Request, res: Response): Promise<void> => {
  const dataConsulta = req.query.data as string;
  const orgaoFiltro = req.query.orgao as string | undefined;

  if (!dataConsulta || typeof dataConsulta !== 'string') {
    res.status(400).json({
      erro: 'Parametro data e obrigatorio',
      exemplo: '/lista?data=2026-03-15',
    });
    return;
  }

  const checagem = validarDataConsulta(dataConsulta);
  if (!checagem.valida) {
    res.status(400).json({
      erro: 'Parametro data invalido',
      mensagem: 'O parametro data deve ser uma data valida no formato AAAA-MM-DD (ex: 2026-03-15) ou ISO 8601 no calendario',
      exemplo: '/lista?data=2026-03-15',
    });
    return;
  }

  let orgaoNormalizado: string | undefined;
  if (orgaoFiltro !== undefined) {
    const orgaoUpper = orgaoFiltro.toUpperCase();
    if (!orgaoValido(orgaoUpper)) {
      res.status(400).json({
        erro: 'Parametro orgao invalido',
        mensagem: `O orgao informado '${orgaoFiltro}' e invalido. Esperado um dos seguintes: ${ORGAOS_VALIDOS.join(', ')}`,
        exemplo: '/lista?data=2026-03-15&orgao=RIM',
      });
      return;
    }
    orgaoNormalizado = orgaoUpper;
  }

  try {
    const resultado = await ledger.listaNaData(checagem.normalizada!, orgaoNormalizado);

    res.status(200).json(resultado);
  } catch (erro: any) {
    // 503 quando o peer nao respondeu (rede fora do ar); 500 nos outros casos
    res.status(erro.codigo === 'REDE_INDISPONIVEL' ? 503 : 500).json({
      erro: 'Erro interno ao consultar lista na data',
      mensagem: erro.message,
    });
  }
});

// GET /cets - Lista as CETs ativas credenciadas no ledger
rotasConsultas.get('/cets', async (_req: Request, res: Response): Promise<void> => {
  try {
    const todas = await ledger.listarCets();
    const ativas = todas.filter((c) => c.ativa);
    res.status(200).json({
      totalCets: ativas.length,
      cets: ativas,
    });
  } catch (erro: any) {
    res.status(erro.codigo === 'REDE_INDISPONIVEL' ? 503 : 500).json({
      erro: 'Erro interno ao consultar CETs credenciadas',
      mensagem: erro.message,
    });
  }
});
