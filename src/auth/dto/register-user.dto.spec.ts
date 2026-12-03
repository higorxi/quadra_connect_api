import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ProfileType } from '../../common/enums/profile-type.enum';
import { RegisterUserDto } from './register-user.dto';

async function propertiesWithError(payload: Record<string, unknown>) {
  const dto = plainToInstance(RegisterUserDto, payload);
  const errors = await validate(dto, { whitelist: true });
  return errors.map((error) => error.property);
}

const base = { email: 'a@teste.com', password: 'senha123' };

describe('RegisterUserDto', () => {
  it.each([ProfileType.CUSTOMER, ProfileType.COMPANY])(
    'aceita o perfil %s',
    async (profileType) => {
      expect(await propertiesWithError({ ...base, profileType })).not.toContain(
        'profileType',
      );
    },
  );

  it('recusa o perfil ADMIN no cadastro público', async () => {
    expect(
      await propertiesWithError({ ...base, profileType: ProfileType.ADMIN }),
    ).toContain('profileType');
  });

  it('recusa senha com menos de 6 caracteres', async () => {
    expect(
      await propertiesWithError({
        ...base,
        password: '123',
        profileType: ProfileType.CUSTOMER,
      }),
    ).toContain('password');
  });
});
