import { ALLOWED_PROFILES_KEY } from '../auth/decorators/allowed-profiles.decorator';
import { ProfileType } from '../common/enums/profile-type.enum';
import { UsersController } from './users.controller';

const perfis = (metodo: keyof UsersController): unknown =>
  Reflect.getMetadata(ALLOWED_PROFILES_KEY, UsersController.prototype[metodo]);

describe('UsersController (autorização)', () => {
  it('só o administrador lista e consulta outros usuários', () => {
    expect(perfis('findAll')).toEqual([ProfileType.ADMIN]);
    expect(perfis('findOne')).toEqual([ProfileType.ADMIN]);
  });

  it('qualquer usuário logado consulta o próprio perfil', () => {
    expect(perfis('me')).toBeUndefined();
  });
});
