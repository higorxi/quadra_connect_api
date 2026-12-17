import { IsCpf, SoDigitos } from '../../common/validators/documento';
import { IsOptional, IsString, MinLength } from 'class-validator';

export class CreateCustomerDto {
  @IsString()
  @MinLength(2)
  name!: string;

  @SoDigitos()
  @IsString()
  @IsCpf()
  cpf!: string;

  @IsOptional()
  @IsString()
  phone?: string;
}
