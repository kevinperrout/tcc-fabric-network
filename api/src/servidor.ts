import express, { Request, Response, NextFunction } from 'express';
import swaggerUi from 'swagger-ui-express';
import { config } from './config';
import { rotasEventos } from './rotas/eventos';
import { rotasConsultas } from './rotas/consultas';
import { rotasBlockchain } from './rotas/blockchain';
import { especificacaoSwagger } from './swagger';

import path from 'path';

export const app = express();

app.use(express.json());

// Middleware para capturar JSON malformado enviado no corpo da requisicao e responder HTTP 400 em JSON
app.use((err: any, req: Request, res: Response, next: NextFunction) => {
  if (err instanceof SyntaxError && 'status' in err && (err as any).status === 400 && 'body' in err) {
    res.status(400).json({
      erro: 'JSON malformado',
      detalhes: [err.message || 'Sintaxe JSON invalida no corpo da requisicao'],
    });
    return;
  }
  next(err);
});

// CORS para consultas web
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') {
    res.sendStatus(204);
    return;
  }
  next();
});

app.use((req, res, next) => {
  const agora = new Date().toISOString();
  console.log(`[${agora}] ${req.method} ${req.url}`);
  next();
});

// Arquivos estaticos do Portal Publico
app.use(express.static(path.resolve(__dirname, '../../portal')));

app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(especificacaoSwagger));
app.get('/docs', (req, res) => res.redirect('/api-docs'));

app.get('/health', (req, res) => {
  res.status(200).json({
    status: 'ONLINE',
    modo: config.usarFabricFalso ? 'CHAINCODE_FALSO_MEMORIA' : 'FABRIC_REAL',
    horario: new Date().toISOString(),
  });
});

app.use(rotasEventos);
app.use(rotasConsultas);
// Botao "Ver na blockchain": transacoes e blocos como o peer do SNT guardou
app.use(rotasBlockchain);

if (process.env.NODE_ENV !== 'test') {
  app.listen(config.porta, () => {
    console.log(`[API] Servidor ativo na porta ${config.porta}`);
    console.log(`[API] Modo: ${config.usarFabricFalso ? 'Simulacao (memoria)' : 'Fabric Real'}`);
    console.log(`[API] Documentacao Swagger: http://localhost:${config.porta}/api-docs`);
  });
}
