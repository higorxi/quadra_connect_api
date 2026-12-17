import { IsCnpj, SoDigitos } from '../../common/validators/documento';
import { IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class CreateCompanyDto {
  @IsString()
  @IsNotEmpty()
  name!: string;

  @SoDigitos()
  @IsString()
  @IsCnpj()
  cnpj!: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsOptional()
  @IsString()
  description?: string;
}
