import { UseGuards, Controller, Get, Param } from '@nestjs/common';
import { UsersService } from './users.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ProfileAccessGuard } from '../auth/guards/profile-access.guard';
import { AllowedProfiles } from '../auth/decorators/allowed-profiles.decorator';
import { ProfileType } from '../common/enums/profile-type.enum';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';

@Controller('users')
@UseGuards(JwtAuthGuard, ProfileAccessGuard)
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  // Listar e consultar outros usuários expõe e-mails: só o administrador.
  @Get()
  @AllowedProfiles(ProfileType.ADMIN)
  async findAll() {
    return this.usersService.findAll();
  }

  @Get('me/profile')
  async me(@CurrentUser() user: AuthenticatedUser) {
    return this.usersService.findMe(user);
  }

  @Get(':id')
  @AllowedProfiles(ProfileType.ADMIN)
  async findOne(@Param('id') id: string) {
    return this.usersService.findOne(id);
  }
}
