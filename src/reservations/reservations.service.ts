import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  Prisma,
  ReservationStatus,
} from '../../generated/prisma/client/client';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { ProfileType } from '../common/enums/profile-type.enum';
import { CompaniesService } from '../companies/companies.service';
import { CustomersService } from '../customers/customers.service';
import { PrismaService } from '../prisma/prisma.service';
import { CreateReservationDto } from './dto/create-reservation.dto';
import { UpdateReservationDto } from './dto/update-reservation.dto';
import { ReservationSummary } from './interfaces/reservation-summary.interface';
import { isWithinOpeningHours } from '../units/opening-hours';

// Transições de status permitidas. REJECTED, CANCELLED e COMPLETED são finais:
// uma reserva encerrada não volta a ocupar o horário (RN02), porque o horário
// pode já ter sido reservado por outro cliente.
const allowedTransitions: Record<ReservationStatus, ReservationStatus[]> = {
  [ReservationStatus.PENDING]: [
    ReservationStatus.CONFIRMED,
    ReservationStatus.REJECTED,
    ReservationStatus.CANCELLED,
  ],
  [ReservationStatus.CONFIRMED]: [
    ReservationStatus.COMPLETED,
    ReservationStatus.CANCELLED,
  ],
  [ReservationStatus.REJECTED]: [],
  [ReservationStatus.CANCELLED]: [],
  [ReservationStatus.COMPLETED]: [],
};

// Falha de serialização do PostgreSQL (SQLSTATE 40001): outra transação
// concorrente venceu. O Prisma a entrega como P2034 durante as consultas, ou como
// erro do driver (cause.originalCode = '40001') quando ela ocorre no COMMIT.
function isSerializationFailure(error: unknown): boolean {
  if (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2034'
  ) {
    return true;
  }
  const cause = (error as { cause?: { originalCode?: string } } | null)?.cause;
  return cause?.originalCode === '40001';
}

const reservationRelations = {
  unit: { select: { companyId: true, name: true } },
  customer: { select: { name: true } },
};

@Injectable()
export class ReservationsService {
  constructor(
    private readonly prismaService: PrismaService,
    private readonly customersService: CustomersService,
    private readonly companiesService: CompaniesService,
  ) {}

  async create(
    authenticatedUser: AuthenticatedUser,
    createReservationDto: CreateReservationDto,
  ): Promise<ReservationSummary> {
    const customer = await this.customersService.findByUserIdOrThrow(
      authenticatedUser.sub,
    );
    const unit = await this.prismaService.unit.findUnique({
      where: { id: createReservationDto.unitId },
    });

    if (!unit) {
      throw new NotFoundException('Unidade não encontrada.');
    }

    const startTime = new Date(createReservationDto.startTime);
    const endTime = new Date(createReservationDto.endTime);

    if (Number.isNaN(startTime.getTime()) || Number.isNaN(endTime.getTime())) {
      throw new BadRequestException('Datas da reserva inválidas.');
    }

    if (endTime <= startTime) {
      throw new BadRequestException(
        'A data final deve ser maior que a data inicial.',
      );
    }

    if (startTime.getTime() <= Date.now()) {
      throw new BadRequestException(
        'Não é possível reservar um horário que já passou.',
      );
    }

    if (!isWithinOpeningHours(unit, startTime, endTime)) {
      throw new BadRequestException(
        `A quadra funciona das ${unit.openTime} às ${unit.closeTime}.`,
      );
    }

    // Preço sempre calculado no servidor a partir do valor por hora da quadra.
    const totalPrice = this.computeTotalPrice(
      startTime,
      endTime,
      unit.pricePerHour,
    );
    const conflictMessage =
      'Já existe uma reserva para essa unidade no período informado.';

    // Verificação de conflito e criação na mesma transação SERIALIZABLE:
    // duas reservas simultâneas para o mesmo horário não passam juntas.
    try {
      const reservation = await this.prismaService.$transaction(
        async (tx) => {
          const overlappingReservation = await tx.reservation.findFirst({
            where: {
              unitId: unit.id,
              status: {
                in: [ReservationStatus.PENDING, ReservationStatus.CONFIRMED],
              },
              startTime: { lt: endTime },
              endTime: { gt: startTime },
            },
            select: { id: true },
          });

          if (overlappingReservation) {
            throw new BadRequestException(conflictMessage);
          }

          return tx.reservation.create({
            data: {
              customerId: customer.id,
              unitId: unit.id,
              startTime,
              endTime,
              status: unit.requiresConfirmation
                ? ReservationStatus.PENDING
                : ReservationStatus.CONFIRMED,
              totalPrice,
              bailPaid: false,
              isSplit: createReservationDto.isSplit ?? false,
            },
            include: reservationRelations,
          });
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );

      return this.toSummary(reservation);
    } catch (error) {
      if (isSerializationFailure(error)) {
        throw new BadRequestException(conflictMessage);
      }
      throw error;
    }
  }

  async findMine(
    authenticatedUser: AuthenticatedUser,
  ): Promise<ReservationSummary[]> {
    const customer = await this.customersService.findByUserIdOrThrow(
      authenticatedUser.sub,
    );
    const reservations = await this.prismaService.reservation.findMany({
      where: { customerId: customer.id },
      include: reservationRelations,
      orderBy: { createdAt: 'desc' },
    });

    return reservations.map((reservation) => this.toSummary(reservation));
  }

  async findForCompany(
    authenticatedUser: AuthenticatedUser,
  ): Promise<ReservationSummary[]> {
    const company = await this.companiesService.findCompanyByUserId(
      authenticatedUser.sub,
    );

    const reservations = await this.prismaService.reservation.findMany({
      where: {
        unit: {
          companyId: company.id,
        },
      },
      include: reservationRelations,
      orderBy: { createdAt: 'desc' },
    });

    return reservations.map((reservation) => this.toSummary(reservation));
  }

  async findOne(
    authenticatedUser: AuthenticatedUser,
    reservationId: string,
  ): Promise<ReservationSummary> {
    const reservation = await this.prismaService.reservation.findUnique({
      where: { id: reservationId },
      include: reservationRelations,
    });

    if (!reservation) {
      throw new NotFoundException('Reserva não encontrada.');
    }

    if (authenticatedUser.profileType === ProfileType.CUSTOMER) {
      const customer = await this.customersService.findByUserIdOrThrow(
        authenticatedUser.sub,
      );
      if (reservation.customerId !== customer.id) {
        throw new ForbiddenException(
          'Você não tem permissão para acessar essa reserva.',
        );
      }
    } else {
      const company = await this.companiesService.findCompanyByUserId(
        authenticatedUser.sub,
      );
      if (reservation.unit.companyId !== company.id) {
        throw new ForbiddenException(
          'Você não tem permissão para acessar essa reserva.',
        );
      }
    }

    return this.toSummary(reservation);
  }

  async update(
    authenticatedUser: AuthenticatedUser,
    reservationId: string,
    updateReservationDto: UpdateReservationDto,
  ): Promise<ReservationSummary> {
    const reservation = await this.prismaService.reservation.findUnique({
      where: { id: reservationId },
      include: {
        unit: true,
      },
    });

    if (!reservation) {
      throw new NotFoundException('Reserva não encontrada.');
    }

    if (authenticatedUser.profileType === ProfileType.CUSTOMER) {
      const customer = await this.customersService.findByUserIdOrThrow(
        authenticatedUser.sub,
      );
      if (reservation.customerId !== customer.id) {
        throw new ForbiddenException('Você não pode alterar essa reserva.');
      }
      if (
        updateReservationDto.status &&
        updateReservationDto.status !== ReservationStatus.CANCELLED
      ) {
        throw new ForbiddenException(
          'Customer só pode cancelar a própria reserva.',
        );
      }
      if (updateReservationDto.bailPaid !== undefined) {
        throw new ForbiddenException(
          'Somente o locador pode registrar o pagamento da caução.',
        );
      }
    } else {
      const company = await this.companiesService.findCompanyByUserId(
        authenticatedUser.sub,
      );
      if (reservation.unit.companyId !== company.id) {
        throw new ForbiddenException('Você não pode alterar essa reserva.');
      }
    }

    if (
      updateReservationDto.status &&
      !allowedTransitions[reservation.status].includes(
        updateReservationDto.status,
      )
    ) {
      throw new BadRequestException(
        `Não é possível mudar a reserva de ${reservation.status} para ${updateReservationDto.status}.`,
      );
    }

    const updatedReservation = await this.prismaService.reservation.update({
      where: { id: reservationId },
      data: {
        status: updateReservationDto.status,
        bailPaid: updateReservationDto.bailPaid,
      },
      include: reservationRelations,
    });
    return this.toSummary(updatedReservation);
  }

  private computeTotalPrice(
    startTime: Date,
    endTime: Date,
    pricePerHour: Prisma.Decimal,
  ): number {
    const durationMs = endTime.getTime() - startTime.getTime();
    const durationHours = durationMs / 1000 / 60 / 60;
    if (durationHours <= 0) {
      throw new BadRequestException('Período da reserva inválido.');
    }
    return Number((durationHours * pricePerHour.toNumber()).toFixed(2));
  }

  private toSummary(reservation: {
    id: string;
    customerId: string;
    unitId: string;
    customer?: { name: string } | null;
    unit?: { name?: string } | null;
    startTime: Date;
    endTime: Date;
    status: ReservationStatus;
    totalPrice: Prisma.Decimal;
    bailPaid: boolean;
    isSplit: boolean;
    createdAt: Date;
    updatedAt: Date;
  }): ReservationSummary {
    return {
      id: reservation.id,
      customerId: reservation.customerId,
      customerName: reservation.customer?.name ?? null,
      unitId: reservation.unitId,
      unitName: reservation.unit?.name ?? null,
      startTime: reservation.startTime,
      endTime: reservation.endTime,
      status: reservation.status,
      totalPrice: reservation.totalPrice.toString(),
      bailPaid: reservation.bailPaid,
      isSplit: reservation.isSplit,
      createdAt: reservation.createdAt,
      updatedAt: reservation.updatedAt,
    };
  }
}
