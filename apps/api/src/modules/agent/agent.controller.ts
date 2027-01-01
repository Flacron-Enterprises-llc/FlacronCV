import { Body, Controller, ForbiddenException, Get, HttpCode, NotFoundException, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { CV } from '@flacroncv/shared-types';
import { CVService } from '../cv/cv.service';
import { AIService } from '../ai/ai.service';
import { CoverLetterService } from '../cover-letter/cover-letter.service';
import { AuditService } from '../audit/audit.service';
import { AuditAction } from '../audit/audit-actions';
import { FeatureFlagGuard, RequireFeature } from '../../common/guards/feature-flag.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ApiKeyGuard, RequireScope } from './api-key.guard';
import { AgentAtsCheckDto, AgentDraftCoverLetterDto } from './dto/agent.dto';
import { cvToPlainText } from './cv-text';

type AgentUser = { uid: string; role: string; apiKeyId: string };

export const ATS_DISCLAIMER =
  'An ATS-style match score compares the CV text with the job advert. It is not a prediction of interviews or hiring outcomes.';
export const DRAFT_NOTICE =
  'Saved as a draft in your FlacronCV account. Nothing was sent to anyone. Review and edit it before you use it.';

function parseJson(text: string): Record<string, unknown> | null {
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  try {
    const v = JSON.parse(cleaned);
    return v && typeof v === 'object' && !Array.isArray(v) ? v : null;
  } catch {
    return null;
  }
}

function stripHtml(html: string): string {
  return html
    .replace(/<\/p>\s*<p[^>]*>/gi, '\n\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}

/**
 * Agent tools (IBM watsonx Orchestrate "FlacronCV Career Documents Agent" and other API clients).
 * Authenticated with the user's personal API key; every call acts as that user, inside their own
 * plan limits, and can reach only their own documents. Read-only, except `draft_cover_letter`,
 * which saves a DRAFT in the user's account and never sends anything to anyone.
 * Documented by /api/v1/agent/openapi.json (AgentOpenApiController), not by Swagger.
 */
@ApiExcludeController()
@Controller('agent')
@UseGuards(ApiKeyGuard, FeatureFlagGuard)
export class AgentController {
  constructor(
    private readonly cvs: CVService,
    private readonly ai: AIService,
    private readonly coverLetters: CoverLetterService,
    private readonly audit: AuditService,
  ) {}

  /** The caller's own CV, or 404 — another user's CV id answers exactly like an unknown one. */
  private async ownCv(id: string, uid: string) {
    try {
      return await this.cvs.findByIdOrThrow(id, uid);
    } catch (e) {
      if (e instanceof ForbiddenException) throw new NotFoundException('CV not found');
      throw e;
    }
  }

  @Get('cvs')
  @RequireScope('cvs:read')
  async listCvs(@CurrentUser() user: AgentUser, @Query('limit') limit?: number) {
    const page = await this.cvs.listByUser(user.uid, 1, Math.min(Number(limit) || 20, 50));
    return {
      items: (page.items as CV[]).map((cv) => ({
        id: cv.id,
        title: cv.title,
        headline: cv.personalInfo?.headline || null,
        status: cv.status,
        templateId: cv.templateId,
        updatedAt: cv.updatedAt,
      })),
      hasMore: page.hasMore,
    };
  }

  @Post('cvs/:id/ats-check')
  @HttpCode(200)
  @RequireScope('ats:check')
  @RequireFeature('aiEnabled')
  async atsCheck(@CurrentUser() user: AgentUser, @Param('id') id: string, @Body() body: AgentAtsCheckDto) {
    const cv = await this.ownCv(id, user.uid);
    const sections = await this.cvs.getSections(id);
    const text = cvToPlainText(cv, sections);
    const result = await this.ai.atsCheck(text || '(empty CV)', body.jobDescription, user.uid);
    await this.audit.logUserAction(AuditAction.AI_GENERATION, { uid: user.uid, role: 'user' }, 'ai', 'ats-check', {
      metadata: { feature: 'ats-check', via: 'api_key', apiKeyId: user.apiKeyId, provider: result.provider, model: result.model, tokensUsed: result.tokensUsed },
    });
    const parsed = parseJson(result.content);
    return {
      cvId: cv.id,
      cvTitle: cv.title,
      ...(parsed ? { analysis: parsed } : { analysisText: result.content }),
      disclaimer: ATS_DISCLAIMER,
    };
  }

  @Post('cover-letters')
  @HttpCode(201)
  @RequireScope('cover_letters:draft')
  @RequireFeature('coverLettersEnabled', 'aiEnabled')
  async draftCoverLetter(@CurrentUser() user: AgentUser, @Body() body: AgentDraftCoverLetterDto) {
    // Fails with 404 before anything is created when the CV is not the caller's.
    await this.ownCv(body.cvId, user.uid);
    const letter = await this.coverLetters.create(
      user.uid,
      {
        title: `${body.jobTitle} – ${body.companyName}`.slice(0, 200),
        jobTitle: body.jobTitle,
        companyName: body.companyName,
        jobDescription: body.jobDescription || '',
        linkedCVId: body.cvId,
        tone: (body.tone as 'professional') || 'professional',
        language: body.language,
        generateWithAI: true,
      },
      { uid: user.uid, role: 'user' },
    );
    return {
      id: letter.id,
      title: letter.title,
      status: letter.status,
      jobTitle: letter.jobTitle,
      companyName: letter.companyName,
      text: stripHtml(letter.content || ''),
      notice: DRAFT_NOTICE,
    };
  }
}
