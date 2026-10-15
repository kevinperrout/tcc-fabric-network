import express from 'express';
import swaggerUi from 'swagger-ui-express';
import { config } from './config';
import { rotasEventos } from './rotas/eventos';
import { rotasConsultas } from './rotas/consultas';
import { especificacaoSwagger } from './swagger';

export const app = express();

app.use(express.json());

app.use((req, res, next) => {
  const agora = new Date().toISOString();
  console.log(`[${agora}] ${req.method} ${req.url}`);
  next();
});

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

if (process.env.NODE_ENV !== 'test') {
  app.listen(config.porta, () => {
    console.log(`[API] Servidor ativo na porta ${config.porta}`);
    console.log(`[API] Modo: ${config.usarFabricFalso ? 'Simulacao (memoria)' : 'Fabric Real'}`);
    console.log(`[API] Documentacao Swagger: http://localhost:${config.porta}/api-docs`);
  });
}
