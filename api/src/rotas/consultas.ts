import { Router, Request, Response } from 'express';
import { config } from '../config';
import { fabricFalso } from '../fabricFalso';

export const rotasConsultas = Router();

// GET /pacientes/:pseudonimo/historico?data=AAAA-MM-DD
// Consulta a linha do tempo de um paciente ate uma determinada data
rotasConsultas.get(
  '/pacientes/:pseudonimo/historico',
  async (req: Request, res: Response): Promise<void> => {
    const { pseudonimo } = req.params;
    const dataLimite = req.query.data as string | undefined;

    if (!pseudonimo) {
      res.status(400).json({ erro: 'Pseudonimo do paciente e obrigatorio na URL' });
      return;
    }

    try {
      let resultado;

      if (config.usarFabricFalso) {
        resultado = fabricFalso.linhaDoTempo(pseudonimo, dataLimite);
      } else {
        throw new Error('Conexao com rede Fabric real ainda nao configurada');
      }

      if (!resultado) {
        res.status(404).json({
          erro: 'Paciente nao encontrado',
          mensagem: `Nenhum evento registrado para o paciente ${pseudonimo} ate a data informada`,
        });
        return;
      }

      res.status(200).json(resultado);
    } catch (erro: any) {
      res.status(500).json({
        erro: 'Erro interno ao consultar historico',
        mensagem: erro.message,
      });
    }
  }
);

// GET /lista?data=AAAA-MM-DD
// Retorna a lista inteira de transplantes reconstruida na data informada
rotasConsultas.get('/lista', async (req: Request, res: Response): Promise<void> => {
  const dataConsulta = req.query.data as string;

  if (!dataConsulta) {
    res.status(400).json({
      erro: 'Parametro data e obrigatorio',
      exemplo: '/lista?data=2026-03-15',
    });
    return;
  }

  try {
    let resultado;

    if (config.usarFabricFalso) {
      resultado = fabricFalso.listaNaData(dataConsulta);
    } else {
      throw new Error('Conexao com rede Fabric real ainda nao configurada');
    }

    res.status(200).json(resultado);
  } catch (erro: any) {
    res.status(500).json({
      erro: 'Erro interno ao consultar lista na data',
      mensagem: erro.message,
    });
  }
});
