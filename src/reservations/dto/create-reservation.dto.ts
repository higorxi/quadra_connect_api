import { IsBoolean, IsDateString, IsOptional, IsUUID } from 'class-validator';

export class CreateReservationDto {
  @IsUUID()
  unitId!: string;

  @IsDateString()
  startTime!: string;

  @IsDateString()
  endTime!: string;

  @IsOptional()
  @IsBoolean()
  isSplit?: boolean;

  // Preço e caução não vêm do cliente: o preço é calculado no servidor
  // e a caução só é marcada como paga pelo locador.
}
