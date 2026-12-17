/* eslint-disable @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-argument -- mocks do Jest são tipados como any */
import {
  BadRequestException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import { compare, hash } from 'bcrypt';
import { ProfileType } from '../common/enums/profile-type.enum';
import { UserRole } from '../common/enums/user-role.enum';
import { CompaniesService } from '../companies/companies.service';
import { CustomersService } from '../customers/customers.service';
import { UsersService } from '../users/users.service';
import { AuthService } from './auth.service';
import { RegisterUserDto } from './dto/register-user.dto';

const customerDto = {
  email: 'cliente@teste.com',
  password: 'senha123',
  profileType: ProfileType.CUSTOMER,
  customer: { name: 'Cliente', cpf: '12345678909', phone: '62999999999' },
} as RegisterUserDto;

const companyDto = {
  email: 'locador@teste.com',
  password: 'senha123',
  profileType: ProfileType.COMPANY,
  company: { name: 'Arena', cnpj: '12345678000199', phone: '62999999999' },
} as RegisterUserDto;

function userRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'user-1',
    email: 'cliente@teste.com',
    password: 'hash',
    role: UserRole.CUSTOMER,
    company: null,
    customer: { id: 'customer-1' },
    ...overrides,
  };
}

describe('AuthService', () => {
  let service: AuthService;
  let jwtService: JwtService;
  let usersService: {
    findByEmail: jest.Mock;
    createAuthUser: jest.Mock;
    findByIdWithRelations: jest.Mock;
    findByEmailWithRelations: jest.Mock;
  };
  let companiesService: { createCompany: jest.Mock };
  let customersService: { createCustomer: jest.Mock };

  beforeEach(async () => {
    usersService = {
      findByEmail: jest.fn().mockResolvedValue(null),
      createAuthUser: jest.fn().mockResolvedValue({ id: 'user-1' }),
      findByIdWithRelations: jest.fn().mockResolvedValue(userRow()),
      findByEmailWithRelations: jest.fn(),
    };
    companiesService = { createCompany: jest.fn() };
    customersService = { createCustomer: jest.fn() };

    const module: TestingModule = await Test.createTestingModule({
      imports: [JwtModule.register({ secret: 'test-secret' })],
      providers: [
        AuthService,
        { provide: UsersService, useValue: usersService },
        { provide: CompaniesService, useValue: companiesService },
        { provide: CustomersService, useValue: customersService },
      ],
    }).compile();

    service = module.get(AuthService);
    jwtService = module.get(JwtService);
  });

  describe('register', () => {
    it('cadastra cliente com a senha protegida por bcrypt', async () => {
      await service.register(customerDto);

      const created = usersService.createAuthUser.mock.calls[0][0];
      expect(created.role).toBe(UserRole.CUSTOMER);
      expect(created.password).not.toBe(customerDto.password);
      expect(await compare(customerDto.password, created.password)).toBe(true);
      expect(created.customer.create).toEqual(
        expect.objectContaining({ cpf: '12345678909' }),
      );
    });

    it('cadastra locador e cria a empresa vinculada', async () => {
      usersService.findByIdWithRelations.mockResolvedValue(
        userRow({
          role: UserRole.LOCATOR,
          company: { id: 'company-1' },
          customer: null,
        }),
      );

      const result = await service.register(companyDto);

      expect(usersService.createAuthUser.mock.calls[0][0].role).toBe(
        UserRole.LOCATOR,
      );
      expect(
        usersService.createAuthUser.mock.calls[0][0].company.create,
      ).toEqual(expect.objectContaining({ name: expect.any(String) }));
      expect(result.user.profileType).toBe(ProfileType.COMPANY);
      expect(result.user.companyId).toBe('company-1');
    });

    it('retorna token JWT com o perfil do usuário', async () => {
      const result = await service.register(customerDto);

      const payload = jwtService.verify(result.accessToken);
      expect(payload.sub).toBe('user-1');
      expect(payload.profileType).toBe(ProfileType.CUSTOMER);
    });

    it('recusa e-mail já cadastrado', async () => {
      usersService.findByEmail.mockResolvedValue(userRow());

      await expect(service.register(customerDto)).rejects.toThrow(
        BadRequestException,
      );
      expect(usersService.createAuthUser).not.toHaveBeenCalled();
    });

    it('recusa CPF já cadastrado sem deixar usuário sem perfil', async () => {
      usersService.createAuthUser.mockRejectedValue({ code: 'P2002' });

      await expect(service.register(customerDto)).rejects.toThrow(
        'E-mail ou CPF já cadastrado.',
      );
      // Um único create grava usuário e cliente juntos: se falha, nada fica gravado.
      expect(usersService.createAuthUser).toHaveBeenCalledTimes(1);
    });

    it('recusa cliente sem os dados pessoais', async () => {
      await expect(
        service.register({ ...customerDto, customer: undefined }),
      ).rejects.toThrow(BadRequestException);
      expect(usersService.createAuthUser).not.toHaveBeenCalled();
    });

    it('recusa locador sem os dados da empresa', async () => {
      await expect(
        service.register({ ...companyDto, company: undefined }),
      ).rejects.toThrow(BadRequestException);
      expect(usersService.createAuthUser).not.toHaveBeenCalled();
    });

    it('recusa cadastro público de administrador', async () => {
      await expect(
        service.register({ ...customerDto, profileType: ProfileType.ADMIN }),
      ).rejects.toThrow(BadRequestException);
      expect(usersService.createAuthUser).not.toHaveBeenCalled();
    });

    it('recusa cadastro sem e-mail ou senha', async () => {
      await expect(
        service.register({ ...customerDto, password: '' }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('login', () => {
    beforeEach(async () => {
      usersService.findByEmailWithRelations.mockResolvedValue(
        userRow({ password: await hash('senha123', 4) }),
      );
    });

    it('autentica com credenciais corretas e emite token JWT', async () => {
      const result = await service.login({
        email: 'cliente@teste.com',
        password: 'senha123',
      });

      expect(jwtService.verify(result.accessToken).sub).toBe('user-1');
      expect(result.user.customerId).toBe('customer-1');
    });

    it('recusa senha incorreta', async () => {
      await expect(
        service.login({ email: 'cliente@teste.com', password: 'errada' }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('recusa e-mail inexistente com a mesma mensagem', async () => {
      usersService.findByEmailWithRelations.mockResolvedValue(null);

      await expect(
        service.login({ email: 'nao@existe.com', password: 'senha123' }),
      ).rejects.toThrow('Credenciais inválidas.');
    });
  });

  describe('me', () => {
    const authenticated = {
      sub: 'user-1',
      email: 'cliente@teste.com',
      role: UserRole.CUSTOMER,
      profileType: ProfileType.CUSTOMER,
    };

    it('retorna os dados do usuário autenticado', async () => {
      const result = await service.me(authenticated);

      expect(result.id).toBe('user-1');
      expect(result.profileType).toBe(ProfileType.CUSTOMER);
    });

    it('retorna 404 quando o usuário do token não existe mais', async () => {
      usersService.findByIdWithRelations.mockResolvedValue(null);

      await expect(service.me(authenticated)).rejects.toThrow(
        NotFoundException,
      );
    });
  });
});
