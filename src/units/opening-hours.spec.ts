import { isWithinOpeningHours } from './opening-hours';

describe('isWithinOpeningHours', () => {
  const unit = { openTime: '08:00', closeTime: '22:00' };
  // Brasília = UTC-3: 11:00Z = 08:00 local
  const at = (iso: string) => new Date(iso);

  it('aceita reserva dentro do horário', () => {
    expect(
      isWithinOpeningHours(
        unit,
        at('2030-12-01T11:00:00Z'),
        at('2030-12-01T12:30:00Z'),
      ),
    ).toBe(true);
  });

  it('aceita reserva que termina exatamente no fechamento', () => {
    expect(
      isWithinOpeningHours(
        unit,
        at('2030-12-02T00:00:00Z'),
        at('2030-12-02T01:00:00Z'),
      ),
    ).toBe(true);
  });

  it('recusa reserva que começa antes da abertura', () => {
    expect(
      isWithinOpeningHours(
        unit,
        at('2030-12-01T10:30:00Z'),
        at('2030-12-01T11:30:00Z'),
      ),
    ).toBe(false);
  });

  it('recusa reserva que passa do fechamento', () => {
    expect(
      isWithinOpeningHours(
        unit,
        at('2030-12-02T00:30:00Z'),
        at('2030-12-02T01:30:00Z'),
      ),
    ).toBe(false);
  });

  it('com fechamento 00:00 aceita até a meia-noite', () => {
    expect(
      isWithinOpeningHours(
        { openTime: '18:00', closeTime: '00:00' },
        at('2030-12-02T02:00:00Z'),
        at('2030-12-02T03:00:00Z'),
      ),
    ).toBe(true);
  });

  it('sem horário cadastrado aceita qualquer horário', () => {
    expect(
      isWithinOpeningHours(
        { openTime: null, closeTime: null },
        at('2030-12-01T06:00:00Z'),
        at('2030-12-01T07:00:00Z'),
      ),
    ).toBe(true);
  });
});
