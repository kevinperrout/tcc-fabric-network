// Script rapido para testar todos os endpoints da API (Contrato v1.4)
// Pseudonimo de teste no formato do contrato: 64 caracteres hexadecimais
const PSEUDO = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
async function testar() {
  const baseUrl = 'http://localhost:3000';
  const tokenRj = 'token-cet-rj-secreto-dev';

  console.log('--- 1. Testando GET /health ---');
  const resHealth = await fetch(`${baseUrl}/health`);
  console.log('Status:', resHealth.status, await resHealth.json());

  console.log('\n--- 2. Testando POST /eventos sem token (esperado 401) ---');
  const resSemToken = await fetch(`${baseUrl}/eventos`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  });
  console.log('Status:', resSemToken.status, await resSemToken.json());

  console.log('\n--- 3. Testando POST /eventos com campos invalidos / fora do contrato (esperado 400) ---');
  const resInvalido = await fetch(`${baseUrl}/eventos`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${tokenRj}`,
    },
    body: JSON.stringify({ idEventoOrigem: '123', nomeReal: 'Vazamento' }),
  });
  console.log('Status:', resInvalido.status, await resInvalido.json());

  console.log('\n--- 4. Testando POST /eventos com data impossivel 2026-02-30 (esperado 400) ---');
  const resDataInvalida = await fetch(`${baseUrl}/eventos`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${tokenRj}`,
    },
    body: JSON.stringify({
      idEventoOrigem: 'SNT-000100',
      paciente: PSEUDO,
      tipo: 'INCLUSAO',
      orgao: 'RIM',
      cet: 'CET-RJ',
      dataOcorrencia: '2026-02-30T10:00:00.000Z',
      sequencia: 1,
    }),
  });
  console.log('Status:', resDataInvalida.status, await resDataInvalida.json());

  console.log('\n--- 5. Testando POST /eventos (INCLUSAO - esperado 201) ---');
  const evento1 = {
    idEventoOrigem: 'SNT-000101',
    paciente: PSEUDO,
    tipo: 'INCLUSAO',
    orgao: 'RIM',
    cet: 'CET-RJ',
    dataOcorrencia: '2026-10-01T10:00:00.000Z',
    sequencia: 1,
  };
  const resEvento1 = await fetch(`${baseUrl}/eventos`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${tokenRj}`,
    },
    body: JSON.stringify(evento1),
  });
  console.log('Status:', resEvento1.status, await resEvento1.json());

  console.log('\n--- 6. Testando POST /eventos duplicado (esperado 409) ---');
  const resDuplicado = await fetch(`${baseUrl}/eventos`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${tokenRj}`,
    },
    body: JSON.stringify(evento1),
  });
  console.log('Status:', resDuplicado.status, await resDuplicado.json());

  console.log('\n--- 7. Testando POST /eventos (SUSPENSAO - esperado 201) ---');
  const evento2 = {
    idEventoOrigem: 'SNT-000102',
    paciente: PSEUDO,
    tipo: 'SUSPENSAO',
    orgao: 'RIM',
    cet: 'CET-RJ',
    dataOcorrencia: '2026-10-10T14:30:00.000Z',
    sequencia: 2,
  };
  const resEvento2 = await fetch(`${baseUrl}/eventos`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${tokenRj}`,
    },
    body: JSON.stringify(evento2),
  });
  console.log('Status:', resEvento2.status, await resEvento2.json());

  console.log('\n--- 7b. Testando SUSPENSAO de quem ja esta suspenso (esperado 422) ---');
  const resTransicao = await fetch(`${baseUrl}/eventos`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${tokenRj}`,
    },
    body: JSON.stringify({ ...evento2, idEventoOrigem: 'SNT-000103', sequencia: 3, dataOcorrencia: '2026-10-11T09:00:00.000Z' }),
  });
  console.log('Status:', resTransicao.status, await resTransicao.json());

  console.log('\n--- 7c. Testando historico com pseudonimo fora do formato (esperado 400) ---');
  const resPseudoInvalido = await fetch(`${baseUrl}/pacientes/Joao-da-Silva/historico`);
  console.log('Status:', resPseudoInvalido.status, await resPseudoInvalido.json());

  console.log('\n--- 8. Testando GET /pacientes/:pseudonimo/historico ---');
  const resHistorico = await fetch(`${baseUrl}/pacientes/${PSEUDO}/historico`);
  console.log('Status:', resHistorico.status, JSON.stringify(await resHistorico.json(), null, 2));

  console.log('\n--- 9. Testando GET /lista?data=abc (invalida - esperado 400) ---');
  const resDataInvalidaQuery = await fetch(`${baseUrl}/lista?data=abc`);
  console.log('Status:', resDataInvalidaQuery.status, await resDataInvalidaQuery.json());

  console.log('\n--- 10. Testando GET /lista?data=2026-10-05&orgao=RIM ---');
  const resListaPassada = await fetch(`${baseUrl}/lista?data=2026-10-05&orgao=RIM`);
  console.log('Status:', resListaPassada.status, JSON.stringify(await resListaPassada.json(), null, 2));

  console.log('\n--- 11. Testando GET /lista?data=2026-10-15&orgao=CORACAO (esperado vazia) ---');
  const resListaCoracao = await fetch(`${baseUrl}/lista?data=2026-10-15&orgao=CORACAO`);
  console.log('Status:', resListaCoracao.status, JSON.stringify(await resListaCoracao.json(), null, 2));

  console.log('\n--- 12. Testando GET /cets ---');
  const resCets = await fetch(`${baseUrl}/cets`);
  console.log('Status:', resCets.status, JSON.stringify(await resCets.json(), null, 2));
}

testar().catch(console.error);
