import {
  IsBoolean,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  Min,
} from 'class-validator';
import { TIME_PATTERN } from '../opening-hours';

export class CreateUnitDto {
  @IsUUID()
  categoryId!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name!: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsString()
  @IsNotEmpty()
  address!: string;

  @IsString()
  @IsNotEmpty()
  city!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(2)
  state!: string;

  @IsNumber()
  @Min(0)
  pricePerHour!: number;

  @IsOptional()
  @IsBoolean()
  requiresConfirmation?: boolean;

  @IsOptional()
  @IsNumber()
  @Min(0)
  bailValue?: number;

  // "HH:mm", horário de Brasília; fechamento "00:00" = meia-noite.
  // Sem os dois, a quadra aceita qualquer horário.
  @IsOptional()
  @Matches(TIME_PATTERN, {
    message: 'openTime deve estar no formato HH:mm.',
  })
  openTime?: string;

  @IsOptional()
  @Matches(TIME_PATTERN, {
    message: 'closeTime deve estar no formato HH:mm.',
  })
  closeTime?: string;
}
