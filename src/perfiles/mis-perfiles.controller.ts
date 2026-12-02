import { Controller, Get } from '@nestjs/common';
import { CurrentUserId } from '../common/security/current-user-id';
import { PerfilesService } from './perfiles.service';

// HU-GH-01 (CA-15, CA-17): qué perfiles tiene la cuenta de la sesión.
@Controller('perfiles/me')
export class MisPerfilesController {
  constructor(private readonly perfilesService: PerfilesService) {}

  @Get()
  findMine(@CurrentUserId() userId: number) {
    return this.perfilesService.resolverPerfiles(userId);
  }
}
