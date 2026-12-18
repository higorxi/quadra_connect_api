import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { CompaniesModule } from './companies/companies.module';
import { PrismaModule } from './prisma/prisma.module';
import { PrismaService } from './prisma/prisma.service';
import { PrismaThrottlerStorage } from './prisma/prisma-throttler.storage';
import { CustomersModule } from './customers/customers.module';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { CategoriesModule } from './categories/categories.module';
import { UnitsModule } from './units/units.module';
import { ReservationsModule } from './reservations/reservations.module';
import { CommunitiesModule } from './communities/communities.module';
import { ReviewsModule } from './reviews/reviews.module';
import { TransactionsModule } from './transactions/transactions.module';
import { StatisticsModule } from './statistics/statistics.module';
import { ReportsModule } from './reports/reports.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),
    // Limite geral por IP; rotas sensíveis (login/cadastro) têm limite próprio
    // Contadores no PostgreSQL, compartilhados entre as instâncias da Lambda.
    ThrottlerModule.forRootAsync({
      imports: [PrismaModule],
      inject: [PrismaService],
      useFactory: (prisma: PrismaService) => ({
        throttlers: [{ ttl: 60_000, limit: 100 }],
        storage: new PrismaThrottlerStorage(prisma),
      }),
    }),
    AuthModule,
    UsersModule,
    CompaniesModule,
    CategoriesModule,
    UnitsModule,
    ReservationsModule,
    CommunitiesModule,
    ReviewsModule,
    TransactionsModule,
    StatisticsModule,
    ReportsModule,
    PrismaModule,
    CustomersModule,
  ],
  controllers: [AppController],
  providers: [AppService, { provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
