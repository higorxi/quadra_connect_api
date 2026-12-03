/* eslint-disable @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-argument -- mocks do Jest são tipados como any */
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { ReservationStatus } from '../../generated/prisma/client/client';
import { CompaniesService } from '../companies/companies.service';
import { PrismaService } from '../prisma/prisma.service';
import { UnitsService } from './units.service';

const UNIT_ID = '11111111-1111-4111-8111-111111111111';

describe('UnitsService - findAvailability', () => {
  let service: UnitsService;
  let prisma: {
    unit: { findUnique: jest.Mock };
    reservation: { findMany: jest.Mock };
  };

  const query = {
    from: '2026-12-01T03:00:00.000Z',
    to: '2026-12-02T03:00:00.000Z',
  };

  beforeEach(async () => {
    prisma = {
      unit: { findUnique: jest.fn().mockResolvedValue({ id: UNIT_ID }) },
      reservation: { findMany: jest.fn().mockResolvedValue([]) },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UnitsService,
        { provide: PrismaService, useValue: prisma },
        { provide: CompaniesService, useValue: {} },
      ],
    }).compile();

    service = module.get(UnitsService);
  });

  it('retorna os intervalos ocupados do período, ordenados', async () => {
    const busy = [
      {
        startTime: new Date('2026-12-01T18:00:00.000Z'),
        endTime: new Date('2026-12-01T19:00:00.000Z'),
        status: ReservationStatus.CONFIRMED,
      },
    ];
    prisma.reservation.findMany.mockResolvedValue(busy);

    const result = await service.findAvailability(UNIT_ID, query);

    expect(result.unitId).toBe(UNIT_ID);
    expect(result.busy).toEqual(busy);
    expect(prisma.reservation.findMany.mock.calls[0][0].orderBy).toEqual({
      startTime: 'asc',
    });
  });

  it('considera apenas reservas PENDING/CONFIRMED que se sobrepõem ao período', async () => {
    await service.findAvailability(UNIT_ID, query);

    const where = prisma.reservation.findMany.mock.calls[0][0].where;
    expect(where.unitId).toBe(UNIT_ID);
    expect(where.status.in).toEqual([
      ReservationStatus.PENDING,
      ReservationStatus.CONFIRMED,
    ]);
    expect(where.startTime).toEqual({ lt: new Date(query.to) });
    expect(where.endTime).toEqual({ gt: new Date(query.from) });
  });

  it('retorna lista vazia quando a unidade está livre', async () => {
    const result = await service.findAvailability(UNIT_ID, query);

    expect(result.busy).toEqual([]);
  });

  it('retorna 404 quando a unidade não existe', async () => {
    prisma.unit.findUnique.mockResolvedValue(null);

    await expect(service.findAvailability(UNIT_ID, query)).rejects.toThrow(
      NotFoundException,
    );
    expect(prisma.reservation.findMany).not.toHaveBeenCalled();
  });

  it('rejeita período com fim menor ou igual ao início', async () => {
    await expect(
      service.findAvailability(UNIT_ID, { from: query.to, to: query.from }),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejeita período maior que 31 dias', async () => {
    await expect(
      service.findAvailability(UNIT_ID, {
        from: '2026-12-01T00:00:00.000Z',
        to: '2027-02-01T00:00:00.000Z',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejeita datas inválidas', async () => {
    await expect(
      service.findAvailability(UNIT_ID, { from: 'x', to: 'y' }),
    ).rejects.toThrow(BadRequestException);
  });
});

describe('UnitsService - horário de funcionamento', () => {
  let service: UnitsService;
  let prisma: {
    unit: { create: jest.Mock; findUnique: jest.Mock; update: jest.Mock };
    category: { findUnique: jest.Mock };
  };
  const user = { sub: 'user-1' } as never;
  const row = {
    id: UNIT_ID,
    companyId: 'company-1',
    categoryId: 'cat-1',
    name: 'Quadra',
    description: null,
    address: 'Rua 1',
    city: 'Anápolis',
    state: 'GO',
    pricePerHour: { toString: () => '100' },
    requiresConfirmation: false,
    bailValue: null,
    openTime: '08:00',
    closeTime: '22:00',
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  const dto = {
    categoryId: 'cat-1',
    name: 'Quadra',
    address: 'Rua 1',
    city: 'Anápolis',
    state: 'go',
    pricePerHour: 100,
  };

  beforeEach(async () => {
    prisma = {
      unit: {
        create: jest.fn().mockResolvedValue(row),
        findUnique: jest.fn().mockResolvedValue(row),
        update: jest.fn().mockResolvedValue(row),
      },
      category: { findUnique: jest.fn().mockResolvedValue({ id: 'cat-1' }) },
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UnitsService,
        { provide: PrismaService, useValue: prisma },
        {
          provide: CompaniesService,
          useValue: {
            findCompanyByUserId: jest
              .fn()
              .mockResolvedValue({ id: 'company-1' }),
          },
        },
      ],
    }).compile();
    service = module.get(UnitsService);
  });

  it('grava abertura e fechamento e devolve no resumo', async () => {
    const result = await service.create(user, {
      ...dto,
      openTime: '08:00',
      closeTime: '22:00',
    });

    expect(prisma.unit.create.mock.calls[0][0].data).toMatchObject({
      openTime: '08:00',
      closeTime: '22:00',
    });
    expect(result).toMatchObject({ openTime: '08:00', closeTime: '22:00' });
  });

  it('recusa só um dos horários', async () => {
    await expect(
      service.create(user, { ...dto, openTime: '08:00' }),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.unit.create).not.toHaveBeenCalled();
  });

  it('recusa fechamento antes ou igual à abertura', async () => {
    await expect(
      service.create(user, { ...dto, openTime: '22:00', closeTime: '08:00' }),
    ).rejects.toThrow(BadRequestException);
  });

  it('aceita fechamento 00:00 (meia-noite)', async () => {
    await service.create(user, {
      ...dto,
      openTime: '18:00',
      closeTime: '00:00',
    });
    expect(prisma.unit.create).toHaveBeenCalled();
  });

  it('no update valida contra o horário já salvo', async () => {
    await expect(
      service.update(user, UNIT_ID, { closeTime: '07:00' }),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.unit.update).not.toHaveBeenCalled();
  });
});
