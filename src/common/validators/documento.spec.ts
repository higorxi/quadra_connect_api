import { cnpjValido, cpfValido } from './documento';

describe('validação de CPF e CNPJ', () => {
  it('aceita CPF com dígitos verificadores corretos', () => {
    expect(cpfValido('52998224725')).toBe(true);
  });

  it('recusa CPF com dígito errado, repetido ou com tamanho errado', () => {
    expect(cpfValido('52998224726')).toBe(false);
    expect(cpfValido('11111111111')).toBe(false);
    expect(cpfValido('5299822472')).toBe(false);
  });

  it('aceita CNPJ válido e recusa CNPJ com dígito errado', () => {
    expect(cnpjValido('11222333000181')).toBe(true);
    expect(cnpjValido('11222333000182')).toBe(false);
  });
});
