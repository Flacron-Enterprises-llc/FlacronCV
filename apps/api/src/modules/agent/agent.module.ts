import { Module } from '@nestjs/common';
import { CVModule } from '../cv/cv.module';
import { AIModule } from '../ai/ai.module';
import { CoverLetterModule } from '../cover-letter/cover-letter.module';
import { ApiKeysService } from './api-keys.service';
import { ApiKeyGuard } from './api-key.guard';
import { ApiKeysController } from './api-keys.controller';
import { AgentController } from './agent.controller';
import { AgentOpenApiController } from './agent-openapi.controller';
import { IbmBrokerController } from './ibm-broker.controller';

/**
 * Agent integration: personal API keys, the agent tool endpoints with their OpenAPI document,
 * and the IBM Cloud (Open Service Broker) broker for the watsonx Orchestrate catalog listing.
 * Runbook: docs/IBM_PARTNER_CENTER.md.
 */
@Module({
  imports: [CVModule, AIModule, CoverLetterModule],
  controllers: [ApiKeysController, AgentOpenApiController, AgentController, IbmBrokerController],
  providers: [ApiKeysService, ApiKeyGuard],
  exports: [ApiKeysService],
})
export class AgentModule {}
