import { Transform } from 'class-transformer';
import { registerDecorator, ValidationOptions } from 'class-validator';

// Dígito verificador do CPF e do CNPJ (módulo 11).
const digito = (base: number[], pesos: number[]): number => {
  const resto = base.reduce((soma, d, i) => soma + d * pesos[i], 0) % 11;
  return resto < 2 ? 0 : 11 - resto;
};

const valido = (valor: string, tamanho: number, pesos: number[][]): boolean => {
  if (!new RegExp(`^\\d{${tamanho}}$`).test(valor) || /^(\d)\1+$/.test(valor)) {
    return false;
  }
  const d = valor.split('').map(Number);
  const base = d.slice(0, tamanho - 2);
  const dv1 = digito(base, pesos[0]);
  const dv2 = digito([...base, dv1], pesos[1]);
  return d[tamanho - 2] === dv1 && d[tamanho - 1] === dv2;
};

export const cpfValido = (cpf: string): boolean =>
  valido(cpf, 11, [
    [10, 9, 8, 7, 6, 5, 4, 3, 2],
    [11, 10, 9, 8, 7, 6, 5, 4, 3, 2],
  ]);

export const cnpjValido = (cnpj: string): boolean =>
  valido(cnpj, 14, [
    [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2],
    [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2],
  ]);

// Aceita com ou sem máscara: guarda só os dígitos.
export const SoDigitos = () =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.replace(/\D/g, '') : value,
  );

const criar =
  (nome: string, validar: (v: string) => boolean, mensagem: string) =>
  (options?: ValidationOptions) =>
  (object: object, propertyName: string) =>
    registerDecorator({
      name: nome,
      target: object.constructor,
      propertyName,
      options: { message: mensagem, ...options },
      validator: {
        validate: (value: unknown) =>
          typeof value === 'string' && validar(value),
      },
    });

export const IsCpf = criar('isCpf', cpfValido, 'CPF inválido.');
export const IsCnpj = criar('isCnpj', cnpjValido, 'CNPJ inválido.');
