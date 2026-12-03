import { jwtSecret } from './jwt-secret';

describe('jwtSecret', () => {
  const env = { ...process.env };

  afterEach(() => {
    process.env = { ...env };
  });

  it('usa o JWT_SECRET configurado', () => {
    process.env.JWT_SECRET = 'segredo-real';
    expect(jwtSecret()).toBe('segredo-real');
  });

  it('não deixa a API subir sem JWT_SECRET fora dos testes', () => {
    delete process.env.JWT_SECRET;
    process.env.NODE_ENV = 'production';
    expect(() => jwtSecret()).toThrow('JWT_SECRET não configurado.');
  });
});
