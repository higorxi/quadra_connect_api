import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import * as request from 'supertest';
import { jwtSecret } from '../auth/jwt-secret';
import { JwtStrategy } from '../auth/strategies/jwt.strategy';
import { ProfileType } from '../common/enums/profile-type.enum';
import { UserRole } from '../common/enums/user-role.enum';
import { configureApp } from '../configure-app';
import { ReservationsController } from './reservations.controller';
import { ReservationsService } from './reservations.service';

// Teste HTTP: JWT real, guard de perfil e a mesma validação de main.ts.
describe('ReservationsController (HTTP)', () => {
  let app: NestExpressApplication;
  let customerToken: string;
  let companyToken: string;
  const service = {
    create: jest.fn().mockResolvedValue({ id: 'reservation-1' }),
    findMine: jest.fn().mockResolvedValue([]),
    findForCompany: jest.fn().mockResolvedValue([]),
    findOne: jest.fn().mockResolvedValue({ id: 'reservation-1' }),
    update: jest.fn().mockResolvedValue({ id: 'reservation-1' }),
  };
  const body = {
    unitId: '11111111-1111-4111-8111-111111111111',
    startTime: '2030-12-01T18:00:00.000Z',
    endTime: '2030-12-01T19:00:00.000Z',
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [PassportModule, JwtModule.register({ secret: jwtSecret() })],
      controllers: [ReservationsController],
      providers: [
        JwtStrategy,
        { provide: ReservationsService, useValue: service },
      ],
    }).compile();

    app = moduleRef.createNestApplication<NestExpressApplication>();
    configureApp(app);
    await app.init();

    const jwt = moduleRef.get(JwtService);
    customerToken = jwt.sign({
      sub: 'user-customer',
      email: 'cliente@teste.com',
      role: UserRole.CUSTOMER,
      profileType: ProfileType.CUSTOMER,
    });
    companyToken = jwt.sign({
      sub: 'user-company',
      email: 'locador@teste.com',
      role: UserRole.LOCATOR,
      profileType: ProfileType.COMPANY,
    });
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => jest.clearAllMocks());

  const http = () => request(app.getHttpServer());

  it('recusa requisição sem token (401)', async () => {
    await http().get('/reservations/mine').expect(401);
    expect(service.findMine).not.toHaveBeenCalled();
  });

  it('recusa token assinado com outro segredo (401)', async () => {
    const forged = new JwtService({ secret: 'outro' }).sign({
      sub: 'x',
      profileType: ProfileType.COMPANY,
    });

    await http()
      .get('/reservations/company')
      .set('Authorization', `Bearer ${forged}`)
      .expect(401);
  });

  it('cliente cria reserva com o usuário do token', async () => {
    await http()
      .post('/reservations')
      .set('Authorization', `Bearer ${customerToken}`)
      .send(body)
      .expect(201);

    expect(service.create).toHaveBeenCalledWith(
      expect.objectContaining({ sub: 'user-customer' }),
      expect.objectContaining({ unitId: body.unitId }),
    );
  });

  it('recusa preço enviado pelo cliente (400) sem chamar o serviço', async () => {
    await http()
      .post('/reservations')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ ...body, totalPrice: 0 })
      .expect(400);

    expect(service.create).not.toHaveBeenCalled();
  });

  it('locador não pode criar reserva (403)', async () => {
    await http()
      .post('/reservations')
      .set('Authorization', `Bearer ${companyToken}`)
      .send(body)
      .expect(403);
  });

  it('cliente não acessa as reservas da empresa (403)', async () => {
    await http()
      .get('/reservations/company')
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(403);
    expect(service.findForCompany).not.toHaveBeenCalled();
  });

  it('locador lista as reservas das suas quadras', async () => {
    await http()
      .get('/reservations/company')
      .set('Authorization', `Bearer ${companyToken}`)
      .expect(200);
    expect(service.findForCompany).toHaveBeenCalled();
  });

  it('cliente lista, consulta e cancela as próprias reservas', async () => {
    const auth = { Authorization: `Bearer ${customerToken}` };

    await http().get('/reservations/mine').set(auth).expect(200);
    await http().get('/reservations/reservation-1').set(auth).expect(200);
    await http()
      .patch('/reservations/reservation-1')
      .set(auth)
      .send({ status: 'CANCELLED' })
      .expect(200);

    expect(service.findMine).toHaveBeenCalled();
    expect(service.findOne).toHaveBeenCalledWith(
      expect.objectContaining({ sub: 'user-customer' }),
      'reservation-1',
    );
    expect(service.update).toHaveBeenCalledWith(
      expect.anything(),
      'reservation-1',
      { status: 'CANCELLED' },
    );
  });
});
