import crypto from 'crypto';

// Calcula o pseudonimo de um paciente a partir do seu identificador ficticio interno do SNT
// Utiliza HMAC-SHA256 com uma chave secreta, garantindo determinismo e privacidade (LGPD).
export function calcularPseudonimo(
  identificadorFicticio: string,
  segredo: string
): string {
  if (!identificadorFicticio) {
    throw new Error('Identificador ficticio do paciente e obrigatorio');
  }
  if (!segredo) {
    throw new Error('Segredo de pseudonimizacao e obrigatorio');
  }

  return crypto
    .createHmac('sha256', segredo)
    .update(identificadorFicticio)
    .digest('hex');
}
