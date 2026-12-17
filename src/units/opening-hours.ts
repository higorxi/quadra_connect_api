// Horário de funcionamento da quadra, em "HH:mm" no horário de Brasília.
// ponytail: fuso fixo (as quadras são de Anápolis); vira coluna em units se surgir quadra em outro fuso.
const TIME_ZONE = 'America/Sao_Paulo';

export const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

export const toMinutes = (hhmm: string): number => {
  const [hours, minutes] = hhmm.split(':').map(Number);
  return hours * 60 + minutes;
};

// Fechamento "00:00" = meia-noite do fim do dia (é o que o <input type="time"> do painel envia).
export const closeMinutes = (hhmm: string): number =>
  hhmm === '00:00' ? 24 * 60 : toMinutes(hhmm);

const localMinutes = (date: Date): number => {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const get = (type: string) =>
    Number(parts.find((part) => part.type === type)?.value);
  return get('hour') * 60 + get('minute');
};

// Sem horário cadastrado, a quadra aceita qualquer horário (comportamento anterior).
export function isWithinOpeningHours(
  unit: { openTime: string | null; closeTime: string | null },
  startTime: Date,
  endTime: Date,
): boolean {
  if (!unit.openTime || !unit.closeTime) {
    return true;
  }
  const start = localMinutes(startTime);
  const end = start + (endTime.getTime() - startTime.getTime()) / 60_000;
  return (
    start >= toMinutes(unit.openTime) && end <= closeMinutes(unit.closeTime)
  );
}
