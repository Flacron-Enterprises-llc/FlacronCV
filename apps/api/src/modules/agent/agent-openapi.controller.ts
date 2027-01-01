import { Controller, Get, Res } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { Response } from 'express';
import { agentLinks } from './agent-links';
import { AGENT_TONES } from './dto/agent.dto';
import { ATS_DISCLAIMER } from './agent.controller';

const errors = {
  401: { description: 'Missing, invalid or revoked API key' },
  403: { description: 'The API key lacks the scope (INSUFFICIENT_SCOPE), or the plan limit for this action is reached' },
  404: { description: 'Not found in your FlacronCV account' },
  429: { description: 'Rate limit exceeded (60 requests per minute per key); try again in a minute' },
  503: { description: 'This month\u2019s allowance for the action is used up, or the feature is paused; the response message says which' },
};

/** Every success body is wrapped in FlacronCV's envelope: `{ success: true, data: …, timestamp }`. */
const envelope = (description: string, data: Record<string, unknown>) => ({
  description,
  content: {
    'application/json': {
      schema: {
        type: 'object',
        properties: { success: { type: 'boolean' }, data, timestamp: { type: 'string', format: 'date-time' } },
      },
    },
  },
});

export function agentOpenApi(env: NodeJS.ProcessEnv = process.env) {
  const links = agentLinks(env);
  return {
    openapi: '3.0.3',
    info: {
      title: 'FlacronCV Agent Tools',
      version: '1.0.0',
      description:
        'Tools for the FlacronCV Career Documents Agent. They act on your own FlacronCV account with your personal API key (Settings \u2192 API keys) and stay within your plan. They only read your CVs, run a CV-to-job-advert check, or save a cover letter as a draft in your account. They never send, submit or publish anything. ' +
        ATS_DISCLAIMER,
      contact: { name: 'FlacronCV support', url: links.supportUrl, email: 'contact@flacroncv.com' },
    },
    externalDocs: { url: links.docsUrl },
    servers: [{ url: links.apiBaseUrl }],
    security: [{ ApiKeyHeader: [] }, { BearerKey: [] }],
    components: {
      securitySchemes: {
        ApiKeyHeader: { type: 'apiKey', in: 'header', name: 'x-api-key', description: 'Personal API key (fcv_\u2026) from FlacronCV \u2192 Settings \u2192 API keys' },
        BearerKey: { type: 'http', scheme: 'bearer', description: 'The same personal API key as a bearer token' },
      },
    },
    paths: {
      '/agent/cvs': {
        get: {
          operationId: 'listCvs',
          summary: 'List my CVs',
          description: 'Lists the CVs in your FlacronCV account, newest first. Read-only. Needs the cvs:read scope.',
          parameters: [{ name: 'limit', in: 'query', required: false, description: 'Maximum CVs to return (1-50)', schema: { type: 'integer', minimum: 1, maximum: 50, default: 20 } }],
          responses: {
            200: envelope('Your CVs', {
              type: 'object',
              properties: {
                items: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      id: { type: 'string' },
                      title: { type: 'string' },
                      headline: { type: 'string', nullable: true },
                      status: { type: 'string' },
                      templateId: { type: 'string' },
                      updatedAt: { type: 'string' },
                    },
                  },
                },
                hasMore: { type: 'boolean' },
              },
            }),
            ...errors,
          },
        },
      },
      '/agent/cvs/{id}/ats-check': {
        post: {
          operationId: 'checkCvAgainstJob',
          summary: 'Check a CV against a job advert',
          description:
            'Compares one of your CVs with a job advert and returns an ATS-style match score, matched and missing keywords and suggestions. Changes nothing. Uses one r\u00e9sum\u00e9 analysis from your monthly allowance. Needs the ats:check scope.',
          parameters: [{ name: 'id', in: 'path', required: true, description: 'CV id from listCvs', schema: { type: 'string', maxLength: 128 } }],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['jobDescription'],
                  properties: { jobDescription: { type: 'string', maxLength: 15000, description: 'The job advert text' } },
                },
              },
            },
          },
          responses: {
            200: envelope('Match analysis', {
              type: 'object',
              properties: {
                cvId: { type: 'string' },
                cvTitle: { type: 'string' },
                analysis: {
                  type: 'object',
                  properties: {
                    score: { type: 'number', description: '0-100 text match, not a hiring prediction' },
                    matchedKeywords: { type: 'array', items: { type: 'string' } },
                    missingKeywords: { type: 'array', items: { type: 'string' } },
                    suggestions: { type: 'array', items: { type: 'string' } },
                    overallFeedback: { type: 'string' },
                  },
                },
                analysisText: { type: 'string', description: 'Present instead of analysis when the result was not structured' },
                disclaimer: { type: 'string' },
              },
            }),
            ...errors,
          },
        },
      },
      '/agent/cover-letters': {
        post: {
          operationId: 'draftCoverLetter',
          summary: 'Draft a cover letter (saved as a draft)',
          description:
            'Writes a cover letter from one of your CVs and a job advert and saves it as a DRAFT in your FlacronCV account, where you can review and edit it. Nothing is sent to anyone. Uses one cover letter and one AI document credit from your plan. Needs the cover_letters:draft scope.',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['cvId', 'jobTitle', 'companyName'],
                  properties: {
                    cvId: { type: 'string', maxLength: 128, description: 'CV id from listCvs' },
                    jobTitle: { type: 'string', maxLength: 200 },
                    companyName: { type: 'string', maxLength: 200 },
                    jobDescription: { type: 'string', maxLength: 15000 },
                    tone: { type: 'string', enum: [...AGENT_TONES], default: 'professional' },
                    language: { type: 'string', maxLength: 40, description: 'Output language, for example English or French' },
                  },
                },
              },
            },
          },
          responses: {
            201: envelope('The saved draft', {
              type: 'object',
              properties: {
                id: { type: 'string' },
                title: { type: 'string' },
                status: { type: 'string', enum: ['draft'] },
                jobTitle: { type: 'string' },
                companyName: { type: 'string' },
                text: { type: 'string' },
                notice: { type: 'string' },
              },
            }),
            400: { description: 'Invalid request body' },
            ...errors,
          },
        },
      },
    },
  };
}

/**
 * OpenAPI 3.0 document for IBM watsonx Orchestrate ("Import tools from OpenAPI") and other agent platforms.
 * Public (no key needed to read it); every operation still needs a personal API key.
 * Sent with `@Res()` so the `{ success, data }` envelope does not wrap the document itself.
 */
@ApiExcludeController()
@Controller('agent')
export class AgentOpenApiController {
  @Get('openapi.json')
  spec(@Res() res: Response) {
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.status(200).json(agentOpenApi());
  }
}
