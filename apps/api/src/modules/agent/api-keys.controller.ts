import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { FirebaseAuthGuard } from '../../common/guards/firebase-auth.guard';
import { CurrentUser, FirebaseUser } from '../../common/decorators/current-user.decorator';
import { ApiKeysService } from './api-keys.service';
import { CreateApiKeyDto } from './dto/agent.dto';

/** Signed-in users manage their own personal API keys (Settings → API keys). */
@ApiTags('api-keys')
@Controller('api-keys')
@UseGuards(FirebaseAuthGuard)
@ApiBearerAuth()
export class ApiKeysController {
  constructor(private readonly keys: ApiKeysService) {}

  @Get()
  list(@CurrentUser() user: FirebaseUser) {
    return this.keys.list(user.uid);
  }

  @Post()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  create(@CurrentUser() user: FirebaseUser, @Body() body: CreateApiKeyDto) {
    return this.keys.create(
      { uid: user.uid, email: user.email, role: user.role, emailVerified: user.emailVerified === true },
      body.name,
      body.scopes,
    );
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async revoke(@CurrentUser() user: FirebaseUser, @Param('id') id: string) {
    await this.keys.revoke({ uid: user.uid, email: user.email, role: user.role }, id);
  }
}
