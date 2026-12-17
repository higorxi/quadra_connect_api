import { BadRequestException } from '@nestjs/common';
import { ReservationStatus } from '../../generated/prisma/client/client';
import { CompaniesService } from '../companies/companies.service';
import { CustomersService } from '../customers/customers.service';
import { PrismaService } from '../prisma/prisma.service';
import { ReviewsService } from './reviews.service';

describe('ReviewsService.create', () => {
  const user = { sub: 'user-1' } as never;
  const dto = { reservationId: 'res-1', rating: 9 };

  const setup = (status: ReservationStatus) => {
    const prisma = {
      reservation: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'res-1',
          customerId: 'cust-1',
          unitId: 'unit-1',
          status,
          review: null,
        }),
      },
      review: { create: jest.fn().mockResolvedValue({}) },
    };
    const customers = {
      findByUserIdOrThrow: jest.fn().mockResolvedValue({ id: 'cust-1' }),
    };
    const service = new ReviewsService(
      prisma as unknown as PrismaService,
      customers as unknown as CustomersService,
      {} as CompaniesService,
    );
    return { service, prisma };
  };

  it.each([
    ReservationStatus.PENDING,
    ReservationStatus.CONFIRMED,
    ReservationStatus.CANCELLED,
    ReservationStatus.REJECTED,
  ])('recusa avaliar reserva %s', async (status) => {
    const { service, prisma } = setup(status);

    await expect(service.create(user, dto)).rejects.toThrow(
      BadRequestException,
    );
    expect(prisma.review.create).not.toHaveBeenCalled();
  });

  it('aceita avaliar reserva concluída', async () => {
    const { service, prisma } = setup(ReservationStatus.COMPLETED);

    await service.create(user, dto).catch(() => undefined);
    expect(prisma.review.create).toHaveBeenCalled();
  });
});
