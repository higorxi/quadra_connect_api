/* eslint-disable @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-argument -- mocks do Jest são tipados como any */
import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import {
  Prisma,
  ReservationStatus,
} from '../../generated/prisma/client/client';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { ProfileType } from '../common/enums/profile-type.enum';
import { CompaniesService } from '../companies/companies.service';
import { CustomersService } from '../customers/customers.service';
import { PrismaService } from '../prisma/prisma.service';
import { ReservationsService } from './reservations.service';

const UNIT_ID = '11111111-1111-4111-8111-111111111111';
const CUSTOMER_ID = 'customer-1';

const customerUser = {
  sub: 'user-customer',
  email: 'cliente@teste.com',
  profileType: ProfileType.CUSTOMER,
} as AuthenticatedUser;

const companyUser = {
  sub: 'user-company',
  email: 'locador@teste.com',
  profileType: ProfileType.COMPANY,
} as AuthenticatedUser;

function buildReservationRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'reservation-1',
    customerId: CUSTOMER_ID,
    unitId: UNIT_ID,
    customer: { name: 'Cliente' },
    unit: { name: 'Quadra 1', companyId: 'company-1' },
    startTime: new Date('2026-12-01T18:00:00.000Z'),
    endTime: new Date('2026-12-01T19:00:00.000Z'),
    status: ReservationStatus.CONFIRMED,
    totalPrice: new Prisma.Decimal(100),
    bailPaid: false,
    isSplit: false,
    createdAt: new Date('2026-11-01T10:00:00.000Z'),
    updatedAt: new Date('2026-11-01T10:00:00.000Z'),
    ...overrides,
  };
}

describe('ReservationsService', () => {
  let service: ReservationsService;
  let prisma: {
    $transaction: jest.Mock;
    unit: { findUnique: jest.Mock };
    reservation: {
      findFirst: jest.Mock;
      findUnique: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
    };
  };
  let customersService: { findByUserIdOrThrow: jest.Mock };
  let companiesService: { findCompanyByUserId: jest.Mock };

  const unit = {
    id: UNIT_ID,
    companyId: 'company-1',
    name: 'Quadra 1',
    pricePerHour: new Prisma.Decimal(100),
    requiresConfirmation: false,
  };

  beforeEach(async () => {
    prisma = {
      $transaction: jest.fn(),
      unit: { findUnique: jest.fn().mockResolvedValue(unit) },
      reservation: {
        findFirst: jest.fn().mockResolvedValue(null),
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
    };
    prisma.$transaction.mockImplementation(
      (callback: (tx: unknown) => unknown) => callback(prisma),
    );
    customersService = {
      findByUserIdOrThrow: jest.fn().mockResolvedValue({ id: CUSTOMER_ID }),
    };
    companiesService = {
      findCompanyByUserId: jest.fn().mockResolvedValue({ id: 'company-1' }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ReservationsService,
        { provide: PrismaService, useValue: prisma },
        { provide: CustomersService, useValue: customersService },
        { provide: CompaniesService, useValue: companiesService },
      ],
    }).compile();

    service = module.get(ReservationsService);
  });

  describe('create', () => {
    const dto = {
      unitId: UNIT_ID,
      startTime: '2030-12-01T18:00:00.000Z',
      endTime: '2030-12-01T19:30:00.000Z',
    };

    it('cria reserva confirmada e calcula o preço pelo tempo (1,5h x R$100)', async () => {
      prisma.reservation.create.mockImplementation(({ data }) =>
        Promise.resolve(buildReservationRow(data)),
      );

      const result = await service.create(customerUser, dto);

      const createArgs = prisma.reservation.create.mock.calls[0][0];
      expect(createArgs.data.status).toBe(ReservationStatus.CONFIRMED);
      expect(createArgs.data.totalPrice).toBe(150);
      expect(createArgs.data.customerId).toBe(CUSTOMER_ID);
      expect(result.status).toBe(ReservationStatus.CONFIRMED);
    });

    it('cria reserva PENDING quando a unidade exige confirmação', async () => {
      prisma.unit.findUnique.mockResolvedValue({
        ...unit,
        requiresConfirmation: true,
      });
      prisma.reservation.create.mockImplementation(({ data }) =>
        Promise.resolve(buildReservationRow(data)),
      );

      await service.create(customerUser, dto);

      expect(prisma.reservation.create.mock.calls[0][0].data.status).toBe(
        ReservationStatus.PENDING,
      );
    });

    it('rejeita reserva em horário já ocupado (conflito) e não grava', async () => {
      prisma.reservation.findFirst.mockResolvedValue({ id: 'existing' });

      await expect(service.create(customerUser, dto)).rejects.toThrow(
        BadRequestException,
      );
      expect(prisma.reservation.create).not.toHaveBeenCalled();
    });

    it('consulta conflito apenas com reservas PENDING/CONFIRMED que se sobrepõem', async () => {
      prisma.reservation.create.mockImplementation(({ data }) =>
        Promise.resolve(buildReservationRow(data)),
      );

      await service.create(customerUser, dto);

      const where = prisma.reservation.findFirst.mock.calls[0][0].where;
      expect(where.unitId).toBe(UNIT_ID);
      expect(where.status.in).toEqual([
        ReservationStatus.PENDING,
        ReservationStatus.CONFIRMED,
      ]);
      expect(where.startTime).toEqual({ lt: new Date(dto.endTime) });
      expect(where.endTime).toEqual({ gt: new Date(dto.startTime) });
    });

    it('executa a verificação e a criação em transação SERIALIZABLE', async () => {
      prisma.reservation.create.mockImplementation(({ data }) =>
        Promise.resolve(buildReservationRow(data)),
      );

      await service.create(customerUser, dto);

      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(prisma.$transaction.mock.calls[0][1]).toEqual({
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      });
    });

    it('trata falha de serialização (P2034) como conflito de horário', async () => {
      prisma.$transaction.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('conflito de escrita', {
          code: 'P2034',
          clientVersion: 'test',
        }),
      );

      await expect(service.create(customerUser, dto)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('trata falha de serialização no COMMIT (40001 do driver) como conflito', async () => {
      prisma.$transaction.mockRejectedValue(
        Object.assign(new Error('TransactionWriteConflict'), {
          cause: { originalCode: '40001', kind: 'TransactionWriteConflict' },
        }),
      );

      await expect(service.create(customerUser, dto)).rejects.toThrow(
        'Já existe uma reserva',
      );
    });

    it('não mascara outros erros do banco como conflito', async () => {
      prisma.$transaction.mockRejectedValue(new Error('conexão perdida'));

      await expect(service.create(customerUser, dto)).rejects.toThrow(
        'conexão perdida',
      );
    });

    it('rejeita quando a unidade não existe', async () => {
      prisma.unit.findUnique.mockResolvedValue(null);

      await expect(service.create(customerUser, dto)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('rejeita data final menor ou igual à inicial', async () => {
      await expect(
        service.create(customerUser, {
          ...dto,
          endTime: dto.startTime,
        }),
      ).rejects.toThrow(BadRequestException);
      expect(prisma.reservation.create).not.toHaveBeenCalled();
    });

    it('rejeita reserva em horário que já passou', async () => {
      await expect(
        service.create(customerUser, {
          ...dto,
          startTime: '2020-01-01T18:00:00.000Z',
          endTime: '2020-01-01T19:00:00.000Z',
        }),
      ).rejects.toThrow(BadRequestException);
      expect(prisma.reservation.create).not.toHaveBeenCalled();
    });

    it('rejeita reserva fora do horário de funcionamento da quadra', async () => {
      // dto: 18:00Z = 15:00 em Brasília; quadra abre às 16:00
      prisma.unit.findUnique.mockResolvedValue({
        ...unit,
        openTime: '16:00',
        closeTime: '23:00',
      });

      await expect(service.create(customerUser, dto)).rejects.toThrow(
        'A quadra funciona das 16:00 às 23:00.',
      );
      expect(prisma.reservation.create).not.toHaveBeenCalled();
    });

    it('grava a caução sempre como não paga na criação', async () => {
      prisma.reservation.create.mockImplementation(({ data }) =>
        Promise.resolve(buildReservationRow(data)),
      );

      await service.create(customerUser, dto);

      expect(prisma.reservation.create.mock.calls[0][0].data.bailPaid).toBe(
        false,
      );
    });

    it('rejeita datas inválidas', async () => {
      await expect(
        service.create(customerUser, { ...dto, startTime: 'invalida' }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('update (cancelamento)', () => {
    const existing = () =>
      buildReservationRow({ unit: { ...unit, companyId: 'company-1' } });

    it('permite ao cliente cancelar a própria reserva', async () => {
      prisma.reservation.findUnique.mockResolvedValue(existing());
      prisma.reservation.update.mockResolvedValue(
        buildReservationRow({ status: ReservationStatus.CANCELLED }),
      );

      const result = await service.update(customerUser, 'reservation-1', {
        status: ReservationStatus.CANCELLED,
      });

      expect(prisma.reservation.update.mock.calls[0][0].data.status).toBe(
        ReservationStatus.CANCELLED,
      );
      expect(result.status).toBe(ReservationStatus.CANCELLED);
    });

    it('impede o cliente de cancelar reserva de outro cliente', async () => {
      prisma.reservation.findUnique.mockResolvedValue(
        buildReservationRow({ customerId: 'outro-cliente' }),
      );

      await expect(
        service.update(customerUser, 'reservation-1', {
          status: ReservationStatus.CANCELLED,
        }),
      ).rejects.toThrow(ForbiddenException);
      expect(prisma.reservation.update).not.toHaveBeenCalled();
    });

    it('impede o cliente de definir status diferente de CANCELLED', async () => {
      prisma.reservation.findUnique.mockResolvedValue(existing());

      await expect(
        service.update(customerUser, 'reservation-1', {
          status: ReservationStatus.CONFIRMED,
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('permite ao locador da unidade confirmar a reserva pendente', async () => {
      prisma.reservation.findUnique.mockResolvedValue(
        buildReservationRow({
          status: ReservationStatus.PENDING,
          unit: { ...unit, companyId: 'company-1' },
        }),
      );
      prisma.reservation.update.mockResolvedValue(buildReservationRow());

      await service.update(companyUser, 'reservation-1', {
        status: ReservationStatus.CONFIRMED,
      });

      expect(prisma.reservation.update).toHaveBeenCalled();
    });

    it('impede locador de outra empresa de alterar a reserva', async () => {
      prisma.reservation.findUnique.mockResolvedValue(existing());
      companiesService.findCompanyByUserId.mockResolvedValue({
        id: 'company-2',
      });

      await expect(
        service.update(companyUser, 'reservation-1', {
          status: ReservationStatus.CANCELLED,
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('impede o cliente de marcar a caução como paga', async () => {
      prisma.reservation.findUnique.mockResolvedValue(existing());

      await expect(
        service.update(customerUser, 'reservation-1', { bailPaid: true }),
      ).rejects.toThrow(ForbiddenException);
      expect(prisma.reservation.update).not.toHaveBeenCalled();
    });

    it('permite ao locador registrar o pagamento da caução', async () => {
      prisma.reservation.findUnique.mockResolvedValue(existing());
      prisma.reservation.update.mockResolvedValue(
        buildReservationRow({ bailPaid: true }),
      );

      await service.update(companyUser, 'reservation-1', { bailPaid: true });

      expect(prisma.reservation.update.mock.calls[0][0].data.bailPaid).toBe(
        true,
      );
    });

    it('impede o locador de reativar uma reserva cancelada (evita horário duplicado)', async () => {
      prisma.reservation.findUnique.mockResolvedValue(
        buildReservationRow({
          status: ReservationStatus.CANCELLED,
          unit: { ...unit, companyId: 'company-1' },
        }),
      );

      await expect(
        service.update(companyUser, 'reservation-1', {
          status: ReservationStatus.CONFIRMED,
        }),
      ).rejects.toThrow(BadRequestException);
      expect(prisma.reservation.update).not.toHaveBeenCalled();
    });

    it('permite ao locador concluir uma reserva confirmada', async () => {
      prisma.reservation.findUnique.mockResolvedValue(existing());
      prisma.reservation.update.mockResolvedValue(
        buildReservationRow({ status: ReservationStatus.COMPLETED }),
      );

      await service.update(companyUser, 'reservation-1', {
        status: ReservationStatus.COMPLETED,
      });

      expect(prisma.reservation.update.mock.calls[0][0].data.status).toBe(
        ReservationStatus.COMPLETED,
      );
    });

    it('impede o cliente de cancelar uma reserva já concluída', async () => {
      prisma.reservation.findUnique.mockResolvedValue(
        buildReservationRow({
          status: ReservationStatus.COMPLETED,
          unit: { ...unit, companyId: 'company-1' },
        }),
      );

      await expect(
        service.update(customerUser, 'reservation-1', {
          status: ReservationStatus.CANCELLED,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('retorna 404 quando a reserva não existe', async () => {
      prisma.reservation.findUnique.mockResolvedValue(null);

      await expect(
        service.update(customerUser, 'inexistente', {
          status: ReservationStatus.CANCELLED,
        }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('listagens', () => {
    beforeEach(() => {
      Object.assign(prisma.reservation, {
        findMany: jest.fn().mockResolvedValue([buildReservationRow()]),
      });
    });

    it('lista apenas as reservas do cliente autenticado', async () => {
      const result = await service.findMine(customerUser);

      expect(
        (prisma.reservation as unknown as { findMany: jest.Mock }).findMany.mock
          .calls[0][0].where,
      ).toEqual({ customerId: CUSTOMER_ID });
      expect(result).toHaveLength(1);
    });

    it('lista apenas as reservas das quadras do locador', async () => {
      await service.findForCompany(companyUser);

      expect(
        (prisma.reservation as unknown as { findMany: jest.Mock }).findMany.mock
          .calls[0][0].where,
      ).toEqual({ unit: { companyId: 'company-1' } });
    });
  });

  describe('findOne', () => {
    it('bloqueia cliente que não é dono da reserva', async () => {
      prisma.reservation.findUnique.mockResolvedValue(
        buildReservationRow({ customerId: 'outro-cliente' }),
      );

      await expect(
        service.findOne(customerUser, 'reservation-1'),
      ).rejects.toThrow(ForbiddenException);
    });

    it('retorna a reserva ao dono', async () => {
      prisma.reservation.findUnique.mockResolvedValue(buildReservationRow());

      const result = await service.findOne(customerUser, 'reservation-1');

      expect(result.id).toBe('reservation-1');
      expect(result.totalPrice).toBe('100');
    });
  });
});
