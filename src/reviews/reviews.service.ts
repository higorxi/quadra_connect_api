import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { ProfileType } from '../common/enums/profile-type.enum';
import { CompaniesService } from '../companies/companies.service';
import { CustomersService } from '../customers/customers.service';
import { ReservationStatus } from '../../generated/prisma/client/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateReviewDto } from './dto/create-review.dto';
import { CompanyReviewSummary } from './interfaces/company-review-summary.interface';
import { ReviewSummary } from './interfaces/review-summary.interface';

@Injectable()
export class ReviewsService {
  constructor(
    private readonly prismaService: PrismaService,
    private readonly customersService: CustomersService,
    private readonly companiesService: CompaniesService,
  ) {}

  async create(
    authenticatedUser: AuthenticatedUser,
    createReviewDto: CreateReviewDto,
  ): Promise<ReviewSummary> {
    const customer = await this.customersService.findByUserIdOrThrow(
      authenticatedUser.sub,
    );

    const reservation = await this.prismaService.reservation.findUnique({
      where: { id: createReviewDto.reservationId },
      include: {
        review: true,
      },
    });

    if (!reservation) {
      throw new NotFoundException('Reserva não encontrada.');
    }

    if (reservation.customerId !== customer.id) {
      throw new ForbiddenException(
        'Você só pode avaliar reservas realizadas por você.',
      );
    }

    // Só se avalia o que aconteceu: reserva pendente, futura ou cancelada não.
    if (reservation.status !== ReservationStatus.COMPLETED) {
      throw new BadRequestException(
        'Só é possível avaliar reservas concluídas.',
      );
    }

    if (reservation.review) {
      throw new BadRequestException('Essa reserva já possui avaliação.');
    }

    const review = await this.prismaService.review.create({
      data: {
        reservationId: reservation.id,
        customerId: customer.id,
        unitId: reservation.unitId,
        rating: createReviewDto.rating,
        comment: createReviewDto.comment,
      },
    });

    return this.toSummary(review);
  }

  async findByReservation(
    authenticatedUser: AuthenticatedUser,
    reservationId: string,
  ): Promise<ReviewSummary | null> {
    const reservation = await this.prismaService.reservation.findUnique({
      where: { id: reservationId },
      include: {
        unit: {
          select: {
            companyId: true,
          },
        },
      },
    });

    if (!reservation) {
      throw new NotFoundException('Reserva não encontrada.');
    }

    let canAccess = false;

    if (authenticatedUser.profileType === ProfileType.CUSTOMER) {
      const customer = await this.customersService.findByUserIdOrThrow(
        authenticatedUser.sub,
      );
      canAccess = reservation.customerId === customer.id;
    }

    if (authenticatedUser.profileType === ProfileType.COMPANY) {
      const company = await this.companiesService.findCompanyByUserId(
        authenticatedUser.sub,
      );
      canAccess = reservation.unit.companyId === company.id;
    }

    if (!canAccess) {
      throw new ForbiddenException('Você não tem acesso a essa avaliação.');
    }

    const review = await this.prismaService.review.findUnique({
      where: { reservationId },
    });

    return review ? this.toSummary(review) : null;
  }

  async findForCompany(
    authenticatedUser: AuthenticatedUser,
  ): Promise<CompanyReviewSummary[]> {
    const company = await this.companiesService.findCompanyByUserId(
      authenticatedUser.sub,
    );

    const reviews = await this.prismaService.review.findMany({
      where: {
        unit: {
          companyId: company.id,
        },
      },
      select: {
        id: true,
        reservationId: true,
        unitId: true,
        rating: true,
        comment: true,
        createdAt: true,
        updatedAt: true,
        reservation: {
          select: {
            id: true,
            startTime: true,
            endTime: true,
            status: true,
          },
        },
        unit: {
          select: {
            id: true,
            name: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return reviews;
  }

  private toSummary(review: {
    id: string;
    reservationId: string;
    customerId: string;
    unitId: string;
    rating: number;
    comment: string | null;
    createdAt: Date;
    updatedAt: Date;
  }): ReviewSummary {
    return {
      id: review.id,
      reservationId: review.reservationId,
      customerId: review.customerId,
      unitId: review.unitId,
      rating: review.rating,
      comment: review.comment,
      createdAt: review.createdAt,
      updatedAt: review.updatedAt,
    };
  }
}
