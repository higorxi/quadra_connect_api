// Sem JWT_SECRET os tokens seriam assinados com um segredo conhecido e
// poderiam ser forjados; por isso a API não sobe sem ele (exceto nos testes).
export function jwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (secret) {
    return secret;
  }
  if (process.env.NODE_ENV === 'test') {
    return 'test-secret';
  }
  throw new Error('JWT_SECRET não configurado.');
}
