import { Module } from '@nestjs/common';
import { OAuthController, WellKnownController } from './oauth.controller';
import { OAuthService } from './oauth.service';

/** Anmeldung für KI-Programme (OAuth 2.1); abschaltbar mit JOTION_MCP_OAUTH=false. */
@Module({
  controllers: [WellKnownController, OAuthController],
  providers: [OAuthService],
})
export class OAuthModule {}
