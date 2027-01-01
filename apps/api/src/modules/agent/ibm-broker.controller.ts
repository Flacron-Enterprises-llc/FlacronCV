import { timingSafeEqual } from 'node:crypto';
import { Body, Controller, Delete, Get, Param, Patch, Put, Req, Res } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { FirebaseAdminService } from '../firebase/firebase-admin.service';
import { agentLinks } from './agent-links';

/** Must equal the listing's programmatic name in IBM Partner Center (fixed by the owner). */
export const IBM_SERVICE_NAME = 'flacroncv-agent';
export const IBM_DISPLAY_NAME = 'FlacronCV Career Documents Agent';
const COLLECTION = 'ibm_instances';
const ID_RE = /^(?=.*[A-Za-z0-9])[A-Za-z0-9._:-]{1,200}$/;

export interface IbmBrokerSettings {
  username: string;
  password: string;
  serviceId: string;
  freePlanId: string;
}

/** Read at call time, so a new task picks up `set-ids` without a code change. */
export function ibmBrokerSettings(env: NodeJS.ProcessEnv = process.env): IbmBrokerSettings {
  return {
    username: (env.IBM_BROKER_USERNAME ?? '').trim(),
    password: (env.IBM_BROKER_PASSWORD ?? '').trim(),
    serviceId: (env.IBM_SERVICE_ID ?? '').trim(),
    freePlanId: (env.IBM_FREE_PLAN_ID ?? '').trim(),
  };
}

type OsbBody = {
  service_id?: unknown;
  plan_id?: unknown;
  context?: { account_id?: unknown; crn?: unknown };
  enabled?: unknown;
};

type StoredInstance = {
  id: string;
  serviceId: string;
  planId: string;
  accountId: string | null;
  crn: string | null;
  status: 'active' | 'deprovisioned';
  enabled: boolean;
  createdAt: Date;
  updatedAt: Date;
  deprovisionedAt: Date | null;
};

const str = (x: unknown) => (typeof x === 'string' && x.length > 0 && x.length <= 200 ? x : null);

function safeEqual(a: string, b: string) {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

const millis = (v: unknown): number => {
  if (v instanceof Date) return v.getTime();
  const t = v as { toMillis?: () => number; toDate?: () => Date };
  if (typeof t?.toMillis === 'function') return t.toMillis();
  if (typeof t?.toDate === 'function') return t.toDate().getTime();
  return new Date(v as string).getTime() || Date.now();
};

/**
 * Open Service Broker API v2 (2.12) for the IBM Cloud catalog listing "FlacronCV Career Documents Agent"
 * (type Agent). IBM's Resource Controller calls it with HTTP Basic auth. Register
 * `https://api.flacroncv.com/api/v1/ibm-broker` in Partner Center → Brokers.
 *
 * Free plan only: provisioning records the IBM instance and points the buyer at Settings → API keys. The agent's
 * tools then use that person's own FlacronCV API key, so their plan, limits and data isolation apply exactly as in
 * the app. Nothing here creates users, and no secret is ever returned in a binding.
 *
 * Responses use raw OSB bodies (`{}` / `{ description }`) via `@Res()`, so the app's `{ success, data }` envelope
 * and error filter do not reshape them. Not in Swagger.
 */
@ApiExcludeController()
@SkipThrottle()
@Controller('ibm-broker')
export class IbmBrokerController {
  constructor(private readonly firebase: FirebaseAdminService) {}

  private get col() {
    return this.firebase.firestore.collection(COLLECTION);
  }

  private configured(s = ibmBrokerSettings()) {
    return !!(s.username && s.password && s.serviceId && s.freePlanId);
  }

  /** Returns settings when the call may proceed; otherwise it has already answered. */
  private authorize(req: Request, res: Response): IbmBrokerSettings | null {
    const s = ibmBrokerSettings();
    if (!this.configured(s)) {
      res.status(503).json({ description: 'Broker is not configured', configured: false });
      return null;
    }
    const [scheme, encoded] = (req.header('authorization') ?? '').split(' ');
    const decoded = scheme === 'Basic' && encoded ? Buffer.from(encoded, 'base64').toString('utf8') : '';
    const i = decoded.indexOf(':');
    const user = i >= 0 ? decoded.slice(0, i) : '';
    const pass = i >= 0 ? decoded.slice(i + 1) : '';
    // Evaluate both comparisons so timing does not reveal which half was wrong.
    const okUser = safeEqual(user, s.username);
    const okPass = safeEqual(pass, s.password);
    if (!user || !okUser || !okPass) {
      res.setHeader('WWW-Authenticate', 'Basic realm="ibm-broker"');
      res.status(401).json({ description: 'Invalid broker credentials' });
      return null;
    }
    return s;
  }

  private async find(id: string): Promise<StoredInstance | null> {
    if (!ID_RE.test(id)) return null;
    const doc = await this.col.doc(id).get();
    return doc.exists ? (doc.data() as StoredInstance) : null;
  }

  @Get()
  root(@Res() res: Response) {
    res.status(200).json({ ok: true, name: 'flacroncv-osb-broker', configured: this.configured() });
  }

  @Get('v2/catalog')
  catalog(@Req() req: Request, @Res() res: Response) {
    const s = this.authorize(req, res);
    if (!s) return;
    const links = agentLinks();
    res.status(200).json({
      services: [
        {
          id: s.serviceId,
          name: IBM_SERVICE_NAME,
          description:
            'Career documents agent: lists your FlacronCV CVs, checks a CV against a job advert and drafts cover letters saved as drafts in your account. Never sends anything.',
          bindable: true,
          plan_updateable: false,
          tags: ['agent', 'hr', 'career', 'cv'],
          metadata: { displayName: IBM_DISPLAY_NAME, documentationUrl: links.docsUrl, supportUrl: links.supportUrl },
          plans: [
            {
              id: s.freePlanId,
              name: 'free',
              description: 'Free to add. Tools use your own FlacronCV account and API key, within your FlacronCV plan.',
              free: true,
              bindable: true,
            },
          ],
        },
      ],
    });
  }

  @Put('v2/service_instances/:instanceId')
  async provision(@Req() req: Request, @Res() res: Response, @Param('instanceId') instanceId: string, @Body() body: OsbBody) {
    const s = this.authorize(req, res);
    if (!s) return;
    if (!ID_RE.test(instanceId) || body?.service_id !== s.serviceId || body?.plan_id !== s.freePlanId) {
      res.status(400).json({ error: 'BadRequest', description: 'Unknown service_id or plan_id' });
      return;
    }
    const dashboard_url = agentLinks().apiKeyPage;
    const existing = await this.find(instanceId);
    if (existing) {
      if (existing.status === 'active' && existing.planId === body.plan_id && existing.serviceId === body.service_id) {
        res.status(200).json({ dashboard_url });
      } else {
        res.status(409).json({ description: 'Instance already exists with different attributes' });
      }
      return;
    }
    const now = new Date();
    const inst: StoredInstance = {
      id: instanceId,
      serviceId: s.serviceId,
      planId: s.freePlanId,
      accountId: str(body.context?.account_id),
      crn: str(body.context?.crn),
      status: 'active',
      enabled: true,
      createdAt: now,
      updatedAt: now,
      deprovisionedAt: null,
    };
    await this.col.doc(instanceId).set(inst);
    res.status(201).json({ dashboard_url });
  }

  @Patch('v2/service_instances/:instanceId')
  async update(@Req() req: Request, @Res() res: Response, @Param('instanceId') instanceId: string, @Body() body: OsbBody) {
    const s = this.authorize(req, res);
    if (!s) return;
    if (body?.plan_id !== undefined && body.plan_id !== s.freePlanId) {
      res.status(422).json({ error: 'PlanChangeNotSupported', description: 'This service has a single plan.' });
      return;
    }
    const inst = await this.find(instanceId);
    if (!inst || inst.status !== 'active') {
      res.status(404).json({ description: 'Unknown instance' });
      return;
    }
    res.status(200).json({});
  }

  @Delete('v2/service_instances/:instanceId')
  async deprovision(@Req() req: Request, @Res() res: Response, @Param('instanceId') instanceId: string) {
    if (!this.authorize(req, res)) return;
    const inst = await this.find(instanceId);
    if (!inst || inst.status !== 'active') {
      res.status(410).json({});
      return;
    }
    const now = new Date();
    // Kept (marked deprovisioned), never deleted: the record is the audit trail of the IBM instance.
    await this.col.doc(instanceId).update({ status: 'deprovisioned', deprovisionedAt: now, updatedAt: now });
    res.status(200).json({});
  }

  @Get('v2/service_instances/:instanceId/last_operation')
  lastOperation(@Req() req: Request, @Res() res: Response) {
    if (!this.authorize(req, res)) return;
    // Every operation completes synchronously.
    res.status(200).json({ state: 'succeeded' });
  }

  @Put('v2/service_instances/:instanceId/service_bindings/:bindingId')
  async bind(@Req() req: Request, @Res() res: Response, @Param('instanceId') instanceId: string) {
    if (!this.authorize(req, res)) return;
    const inst = await this.find(instanceId);
    if (!inst || inst.status !== 'active') {
      res.status(422).json({ description: 'Instance is not active' });
      return;
    }
    const links = agentLinks();
    // No secret in a binding: each person creates their own API key in FlacronCV (shown once, stored as a hash).
    res.status(201).json({
      credentials: {
        api_base_url: links.apiBaseUrl,
        openapi_url: links.openapiUrl,
        docs_url: links.docsUrl,
        api_key_page: links.apiKeyPage,
        auth: 'Create a personal API key in FlacronCV (Settings → API keys) and send it as the x-api-key header or as Authorization: Bearer.',
      },
    });
  }

  @Delete('v2/service_instances/:instanceId/service_bindings/:bindingId')
  unbind(@Req() req: Request, @Res() res: Response) {
    if (!this.authorize(req, res)) return;
    res.status(200).json({});
  }

  /** IBM Cloud state extension: IBM disables/enables an instance (for example when an account is suspended). */
  @Get('bluemix_v1/service_instances/:instanceId')
  async state(@Req() req: Request, @Res() res: Response, @Param('instanceId') instanceId: string) {
    if (!this.authorize(req, res)) return;
    const inst = await this.find(instanceId);
    if (!inst) {
      res.status(404).json({ description: 'Unknown instance' });
      return;
    }
    res.status(200).json({ active: inst.status === 'active', enabled: inst.enabled, last_active: millis(inst.updatedAt) });
  }

  @Put('bluemix_v1/service_instances/:instanceId')
  async setState(@Req() req: Request, @Res() res: Response, @Param('instanceId') instanceId: string, @Body() body: OsbBody) {
    if (!this.authorize(req, res)) return;
    if (typeof body?.enabled !== 'boolean') {
      res.status(400).json({ description: 'enabled must be a boolean' });
      return;
    }
    const inst = await this.find(instanceId);
    if (!inst) {
      res.status(404).json({ description: 'Unknown instance' });
      return;
    }
    const now = new Date();
    await this.col.doc(instanceId).update({ enabled: body.enabled, updatedAt: now });
    res.status(200).json({ active: inst.status === 'active', enabled: body.enabled, last_active: now.getTime() });
  }
}
