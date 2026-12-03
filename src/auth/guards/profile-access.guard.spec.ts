import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ProfileType } from '../../common/enums/profile-type.enum';
import { ProfileAccessGuard } from './profile-access.guard';

function contextFor(user?: { profileType: ProfileType }) {
  return {
    getHandler: () => undefined,
    getClass: () => undefined,
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
  } as unknown as ExecutionContext;
}

describe('ProfileAccessGuard', () => {
  const reflector = new Reflector();
  const guard = new ProfileAccessGuard(reflector);

  afterEach(() => jest.restoreAllMocks());

  function allow(...profiles: ProfileType[]) {
    jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(profiles);
  }

  it('libera rota sem restrição de perfil', () => {
    allow();
    expect(guard.canActivate(contextFor())).toBe(true);
  });

  it('libera o perfil permitido', () => {
    allow(ProfileType.COMPANY);
    expect(
      guard.canActivate(contextFor({ profileType: ProfileType.COMPANY })),
    ).toBe(true);
  });

  it('bloqueia cliente em rota exclusiva do locador', () => {
    allow(ProfileType.COMPANY);
    expect(() =>
      guard.canActivate(contextFor({ profileType: ProfileType.CUSTOMER })),
    ).toThrow(ForbiddenException);
  });

  it('bloqueia requisição sem usuário autenticado', () => {
    allow(ProfileType.CUSTOMER);
    expect(() => guard.canActivate(contextFor())).toThrow(ForbiddenException);
  });
});
