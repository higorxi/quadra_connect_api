import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateReservationDto } from './create-reservation.dto';

// Mesmas opções do ValidationPipe global (main.ts).
const options = { whitelist: true, forbidNonWhitelisted: true };

const base = {
  unitId: '11111111-1111-4111-8111-111111111111',
  startTime: '2030-12-01T18:00:00.000Z',
  endTime: '2030-12-01T19:00:00.000Z',
};

async function errorsFor(payload: Record<string, unknown>) {
  const dto = plainToInstance(CreateReservationDto, payload);
  const errors = await validate(dto, options);
  return errors.map((error) => error.property);
}

describe('CreateReservationDto', () => {
  it('aceita unidade e período válidos', async () => {
    expect(await errorsFor(base)).toEqual([]);
  });

  it('recusa preço enviado pelo cliente', async () => {
    expect(await errorsFor({ ...base, totalPrice: 0 })).toContain('totalPrice');
  });

  it('recusa caução marcada como paga pelo cliente', async () => {
    expect(await errorsFor({ ...base, bailPaid: true })).toContain('bailPaid');
  });
});
