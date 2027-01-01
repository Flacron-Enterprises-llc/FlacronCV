import { ForbiddenException, INestApplication, NotFoundException, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ThrottlerModule } from '@nestjs/throttler';
import request from 'supertest';
import { CoverLetterStatus } from '@flacroncv/shared-types';
import { AllExceptionsFilter } from '../../common/filters/all-exceptions.filter';
import { TransformInterceptor } from '../../common/interceptors/transform.interceptor';
import { FirebaseAdminService } from '../firebase/firebase-admin.service';
import { CVService } from '../cv/cv.service';
import { AIService } from '../ai/ai.service';
import { CoverLetterService } from '../cover-letter/cover-letter.service';
import { AuditService } from '../audit/audit.service';
import { createMockFirebaseAdmin, makeDecodedToken } from '../../test-utils/mock-firebase-admin';
import { ApiKeysService, hashApiKey } from './api-keys.service';
import { ApiKeyGuard } from './api-key.guard';
import { ApiKeysController } from './api-keys.controller';
import { AgentController } from './agent.controller';
import { AgentOpenApiController, agentOpenApi } from './agent-openapi.controller';
import { IbmBrokerController, IBM_SERVICE_NAME } from './ibm-broker.controller';
import { cvToPlainText } from './cv-text';

/**
 * Agent integration end to end through main.ts's pipeline (prefix, ValidationPipe, filter, envelope):
 * personal API keys (create once / hash only / revoke), per-user isolation of the agent tools,
 * scopes, and the IBM OSB broker's auth and lifecycle codes.
 */
const ALICE = 'alice-uid';
const BOB = 'bob-uid';

const cvDocs: Record<string, { id: string; userId: string; title: string; deletedAt: null; personalInfo: { headline: string; summary: string }; sectionOrder: string[] }> = {
  'cv-a': { id: 'cv-a', userId: ALICE, title: 'Alice CV', deletedAt: null, personalInfo: { headline: 'Engineer', summary: 'Builds APIs' }, sectionOrder: [] },
  'cv-b': { id: 'cv-b', userId: BOB, title: 'Bob CV', deletedAt: null, personalInfo: { headline: 'Designer', summary: 'Designs' }, sectionOrder: [] },
};

describe('Agent integration (API keys, agent tools, IBM broker)', () => {
  let app: INestApplication;
  let fb: ReturnType<typeof createMockFirebaseAdmin>;
  const audit = { logUserAction: jest.fn().mockResolvedValue(undefined) };
  const ai = { atsCheck: jest.fn() };
  const coverLetters = { create: jest.fn() };
  const cvs = {
    listByUser: jest.fn(async (uid: string) => ({
      items: Object.values(cvDocs).filter((c) => c.userId === uid),
      page: 1,
      limit: 20,
      hasMore: false,
    })),
    findByIdOrThrow: jest.fn(async (id: string, uid?: string) => {
      const cv = cvDocs[id];
      if (!cv) throw new NotFoundException('CV not found');
      if (uid && cv.userId !== uid) throw new ForbiddenException('Access denied');
      return cv;
    }),
    getSections: jest.fn(async () => [
      { id: 's1', type: 'skills', title: 'Skills', isVisible: true, order: 1, items: [{ id: 'i1', name: 'TypeScript' }] },
    ]),
  };

  const tokens: Record<string, Record<string, unknown>> = {
    'alice-token': makeDecodedToken({ uid: ALICE, email: 'alice@example.com' }),
    'bob-token': makeDecodedToken({ uid: BOB, email: 'bob@example.com' }),
    'unverified-token': makeDecodedToken({ uid: 'carol', email: 'carol@example.com', email_verified: false }),
  };

  const OLD_ENV = process.env;

  beforeAll(async () => {
    fb = createMockFirebaseAdmin();
    fb.auth.verifyIdToken.mockImplementation(async (t: string) => {
      if (!tokens[t]) throw new Error('bad token');
      return tokens[t];
    });
    await fb.firestore.collection('users').doc(ALICE).set({ uid: ALICE, deletedAt: null, isActive: true });
    await fb.firestore.collection('users').doc(BOB).set({ uid: BOB, deletedAt: null, isActive: true });

    const moduleRef = await Test.createTestingModule({
      imports: [ThrottlerModule.forRoot([{ name: 'default', ttl: 60000, limit: 1000 }])],
      controllers: [ApiKeysController, AgentOpenApiController, AgentController, IbmBrokerController],
      providers: [
        ApiKeysService,
        ApiKeyGuard,
        { provide: FirebaseAdminService, useValue: fb },
        { provide: AuditService, useValue: audit },
        { provide: AIService, useValue: ai },
        { provide: CoverLetterService, useValue: coverLetters },
        { provide: CVService, useValue: cvs },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true, transformOptions: { enableImplicitConversion: true } }),
    );
    app.useGlobalFilters(new AllExceptionsFilter());
    app.useGlobalInterceptors(new TransformInterceptor());
    await app.init();
  });

  afterAll(async () => {
    process.env = OLD_ENV;
    await app.close();
  });

  const createKey = async (token: string, body: Record<string, unknown> = { name: 'Orchestrate' }) =>
    request(app.getHttpServer()).post('/api/v1/api-keys').set('Authorization', `Bearer ${token}`).send(body);

  describe('personal API keys', () => {
    it('shows the full key once and stores only its hash', async () => {
      const res = await createKey('alice-token');
      expect(res.status).toBe(201);
      const key: string = res.body.data.key;
      expect(key).toMatch(/^fcv_[0-9a-f]{12}_[A-Za-z0-9_-]{32}$/);
      expect(res.body.data.scopes).toEqual(['cvs:read', 'ats:check', 'cover_letters:draft']);

      const stored = await fb.firestore.collection('api_keys').doc(hashApiKey(key)).get();
      expect(stored.exists).toBe(true);
      expect(JSON.stringify(stored.data())).not.toContain(key.split('_')[2]);

      const list = await request(app.getHttpServer()).get('/api/v1/api-keys').set('Authorization', 'Bearer alice-token');
      expect(list.status).toBe(200);
      expect(list.body.data.length).toBeGreaterThan(0);
      expect(JSON.stringify(list.body.data)).not.toContain(key);
      expect(audit.logUserAction).toHaveBeenCalledWith('API_KEY_CREATED', expect.objectContaining({ uid: ALICE }), 'api_key', expect.any(String), expect.anything());
    });

    it('needs a signed-in, email-verified user and a known scope', async () => {
      expect((await request(app.getHttpServer()).post('/api/v1/api-keys').send({ name: 'x' })).status).toBe(401);
      expect((await createKey('unverified-token')).status).toBe(403);
      expect((await createKey('alice-token', { name: 'x', scopes: ['admin'] })).status).toBe(400);
      expect((await createKey('alice-token', { name: 'x', extra: 1 })).status).toBe(400);
    });

    it("cannot list or revoke another user's key", async () => {
      const mine = (await createKey('alice-token')).body.data;
      const bobList = await request(app.getHttpServer()).get('/api/v1/api-keys').set('Authorization', 'Bearer bob-token');
      expect(JSON.stringify(bobList.body.data)).not.toContain(mine.id);
      const del = await request(app.getHttpServer()).delete(`/api/v1/api-keys/${mine.id}`).set('Authorization', 'Bearer bob-token');
      expect(del.status).toBe(404);
      // Still works for Alice.
      const ok = await request(app.getHttpServer()).get('/api/v1/agent/cvs').set('x-api-key', mine.key);
      expect(ok.status).toBe(200);
    });

    it('caps active keys at five per user', async () => {
      await fb.firestore.collection('users').doc('dave').set({ uid: 'dave', deletedAt: null });
      tokens['dave-token'] = makeDecodedToken({ uid: 'dave', email: 'dave@example.com' });
      for (let i = 0; i < 5; i++) expect((await createKey('dave-token')).status).toBe(201);
      const sixth = await createKey('dave-token');
      expect(sixth.status).toBe(403);
      expect(sixth.body.code).toBe('API_KEY_LIMIT');
    });
  });

  describe('agent tools', () => {
    let aliceKey: string;
    beforeAll(async () => {
      aliceKey = (await createKey('alice-token')).body.data.key;
    });

    it('rejects missing, unknown and malformed keys', async () => {
      expect((await request(app.getHttpServer()).get('/api/v1/agent/cvs')).status).toBe(401);
      expect((await request(app.getHttpServer()).get('/api/v1/agent/cvs').set('x-api-key', 'fcv_000000000000_nope')).status).toBe(401);
      expect((await request(app.getHttpServer()).get('/api/v1/agent/cvs').set('x-api-key', 'not-a-key')).status).toBe(401);
    });

    it('lists only the key owner\u2019s CVs (x-api-key and Bearer)', async () => {
      const res = await request(app.getHttpServer()).get('/api/v1/agent/cvs').set('x-api-key', aliceKey);
      expect(res.status).toBe(200);
      expect(res.body.data.items.map((c: { id: string }) => c.id)).toEqual(['cv-a']);
      const bearer = await request(app.getHttpServer()).get('/api/v1/agent/cvs').set('Authorization', `Bearer ${aliceKey}`);
      expect(bearer.status).toBe(200);
      expect(cvs.listByUser).toHaveBeenLastCalledWith(ALICE, 1, 20);
    });

    it("answers 404 for another user's CV and never runs the check", async () => {
      ai.atsCheck.mockClear();
      const res = await request(app.getHttpServer())
        .post('/api/v1/agent/cvs/cv-b/ats-check')
        .set('x-api-key', aliceKey)
        .send({ jobDescription: 'Designer wanted' });
      expect(res.status).toBe(404);
      expect(ai.atsCheck).not.toHaveBeenCalled();
    });

    it('runs the ATS check on the caller\u2019s CV as the caller', async () => {
      ai.atsCheck.mockResolvedValueOnce({ content: '```json\n{"score":72,"matchedKeywords":["TypeScript"]}\n```', provider: 'openai', model: 'm', tokensUsed: 10, latencyMs: 5 });
      const res = await request(app.getHttpServer())
        .post('/api/v1/agent/cvs/cv-a/ats-check')
        .set('x-api-key', aliceKey)
        .send({ jobDescription: 'TypeScript engineer' });
      expect(res.status).toBe(200);
      expect(res.body.data.analysis.score).toBe(72);
      expect(res.body.data.disclaimer).toMatch(/not a prediction/);
      const [text, jd, uid] = ai.atsCheck.mock.calls[0];
      expect(text).toContain('TypeScript');
      expect(jd).toBe('TypeScript engineer');
      expect(uid).toBe(ALICE);
    });

    it('validates the ATS body', async () => {
      const res = await request(app.getHttpServer()).post('/api/v1/agent/cvs/cv-a/ats-check').set('x-api-key', aliceKey).send({});
      expect(res.status).toBe(400);
    });

    it('drafts a cover letter as a draft for the caller only', async () => {
      coverLetters.create.mockResolvedValueOnce({
        id: 'cl-1', title: 'Engineer – Acme', status: CoverLetterStatus.DRAFT, jobTitle: 'Engineer', companyName: 'Acme',
        content: '<p>Dear team,</p><p>I am applying.</p>',
      });
      const res = await request(app.getHttpServer())
        .post('/api/v1/agent/cover-letters')
        .set('x-api-key', aliceKey)
        .send({ cvId: 'cv-a', jobTitle: 'Engineer', companyName: 'Acme' });
      expect(res.status).toBe(201);
      expect(res.body.data.status).toBe('draft');
      expect(res.body.data.text).toBe('Dear team,\n\nI am applying.');
      expect(res.body.data.notice).toMatch(/Nothing was sent/);
      expect(coverLetters.create).toHaveBeenCalledWith(ALICE, expect.objectContaining({ linkedCVId: 'cv-a', generateWithAI: true }), expect.objectContaining({ uid: ALICE }));

      coverLetters.create.mockClear();
      const foreign = await request(app.getHttpServer())
        .post('/api/v1/agent/cover-letters')
        .set('x-api-key', aliceKey)
        .send({ cvId: 'cv-b', jobTitle: 'Engineer', companyName: 'Acme' });
      expect(foreign.status).toBe(404);
      expect(coverLetters.create).not.toHaveBeenCalled();
    });

    it('enforces scopes', async () => {
      const readOnly = (await createKey('alice-token', { name: 'read', scopes: ['cvs:read'] })).body.data.key;
      expect((await request(app.getHttpServer()).get('/api/v1/agent/cvs').set('x-api-key', readOnly)).status).toBe(200);
      const denied = await request(app.getHttpServer())
        .post('/api/v1/agent/cover-letters')
        .set('x-api-key', readOnly)
        .send({ cvId: 'cv-a', jobTitle: 'Engineer', companyName: 'Acme' });
      expect(denied.status).toBe(403);
      expect(denied.body.code).toBe('INSUFFICIENT_SCOPE');
    });

    it('stops working once revoked, or when the owner is suspended', async () => {
      await request(app.getHttpServer()).get('/api/v1/api-keys').set('Authorization', 'Bearer bob-token');
      const k = (await createKey('bob-token')).body.data;
      expect((await request(app.getHttpServer()).get('/api/v1/agent/cvs').set('x-api-key', k.key)).status).toBe(200);
      expect((await request(app.getHttpServer()).delete(`/api/v1/api-keys/${k.id}`).set('Authorization', 'Bearer bob-token')).status).toBe(204);
      expect((await request(app.getHttpServer()).get('/api/v1/agent/cvs').set('x-api-key', k.key)).status).toBe(401);

      const k2 = (await createKey('bob-token')).body.data.key;
      await fb.firestore.collection('users').doc(BOB).update({ isActive: false });
      expect((await request(app.getHttpServer()).get('/api/v1/agent/cvs').set('x-api-key', k2)).status).toBe(401);
      await fb.firestore.collection('users').doc(BOB).update({ isActive: true });
    });

    it('serves the OpenAPI document without the envelope', async () => {
      const res = await request(app.getHttpServer()).get('/api/v1/agent/openapi.json');
      expect(res.status).toBe(200);
      expect(res.body.openapi).toBe('3.0.3');
      expect(res.body.success).toBeUndefined();
      expect(Object.keys(res.body.paths)).toEqual(['/agent/cvs', '/agent/cvs/{id}/ats-check', '/agent/cover-letters']);
      expect(res.body.servers[0].url).toBe('https://api.flacroncv.com/api/v1');
      // Only GETs and the two POSTs that are read-only or draft-only.
      const ops = Object.values(res.body.paths).flatMap((p) => Object.keys(p as object));
      expect(ops.sort()).toEqual(['get', 'post', 'post']);
    });
  });

  describe('IBM OSB broker', () => {
    const basic = (u: string, p: string) => `Basic ${Buffer.from(`${u}:${p}`).toString('base64')}`;
    const AUTH = basic('fcv-ibm-user', 'broker-pass');
    const body = { service_id: 'svc-1', plan_id: 'plan-free', context: { account_id: 'acct-1' } };

    it('answers 503 {configured:false} until configured, and health says so', async () => {
      process.env = { ...OLD_ENV, IBM_BROKER_USERNAME: '', IBM_BROKER_PASSWORD: '', IBM_SERVICE_ID: '', IBM_FREE_PLAN_ID: '' };
      const health = await request(app.getHttpServer()).get('/api/v1/ibm-broker');
      expect(health.status).toBe(200);
      expect(health.body).toEqual({ ok: true, name: 'flacroncv-osb-broker', configured: false });
      const cat = await request(app.getHttpServer()).get('/api/v1/ibm-broker/v2/catalog').set('Authorization', AUTH);
      expect(cat.status).toBe(503);
      expect(cat.body.configured).toBe(false);
    });

    describe('when configured', () => {
      beforeAll(() => {
        process.env = { ...OLD_ENV, IBM_BROKER_USERNAME: 'fcv-ibm-user', IBM_BROKER_PASSWORD: 'broker-pass', IBM_SERVICE_ID: 'svc-1', IBM_FREE_PLAN_ID: 'plan-free' };
      });

      it('rejects missing or wrong credentials', async () => {
        expect((await request(app.getHttpServer()).get('/api/v1/ibm-broker/v2/catalog')).status).toBe(401);
        expect((await request(app.getHttpServer()).get('/api/v1/ibm-broker/v2/catalog').set('Authorization', basic('fcv-ibm-user', 'nope'))).status).toBe(401);
      });

      it('publishes one service named as in Partner Center with one free plan', async () => {
        const res = await request(app.getHttpServer()).get('/api/v1/ibm-broker/v2/catalog').set('Authorization', AUTH);
        expect(res.status).toBe(200);
        expect(res.body.services).toHaveLength(1);
        expect(res.body.services[0]).toMatchObject({ id: 'svc-1', name: IBM_SERVICE_NAME, bindable: true });
        expect(IBM_SERVICE_NAME).toBe('flacroncv-agent');
        expect(res.body.services[0].metadata.displayName).toBe('FlacronCV Career Documents Agent');
        expect(res.body.services[0].plans).toEqual([expect.objectContaining({ id: 'plan-free', name: 'free', free: true })]);
      });

      it('provisions idempotently, binds without secrets, and deprovisions with OSB codes', async () => {
        const url = '/api/v1/ibm-broker/v2/service_instances/inst-1';
        const p1 = await request(app.getHttpServer()).put(url).set('Authorization', AUTH).send(body);
        expect(p1.status).toBe(201);
        expect(p1.body.dashboard_url).toBe('https://www.flacroncv.com/en/settings/api-keys?source=ibm-cloud');
        expect((await request(app.getHttpServer()).put(url).set('Authorization', AUTH).send(body)).status).toBe(200);
        expect((await request(app.getHttpServer()).put(url).set('Authorization', AUTH).send({ ...body, plan_id: 'other' })).status).toBe(400);
        expect((await request(app.getHttpServer()).put('/api/v1/ibm-broker/v2/service_instances/inst-x').set('Authorization', AUTH).send({ ...body, service_id: 'x' })).status).toBe(400);

        const bind = await request(app.getHttpServer()).put(`${url}/service_bindings/b-1`).set('Authorization', AUTH).send(body);
        expect(bind.status).toBe(201);
        expect(bind.body.credentials.openapi_url).toBe('https://api.flacroncv.com/api/v1/agent/openapi.json');
        expect(JSON.stringify(bind.body)).not.toContain('broker-pass');
        expect((await request(app.getHttpServer()).delete(`${url}/service_bindings/b-1`).set('Authorization', AUTH)).status).toBe(200);

        expect((await request(app.getHttpServer()).patch(url).set('Authorization', AUTH).send({ plan_id: 'other' })).status).toBe(422);
        expect((await request(app.getHttpServer()).get(`${url}/last_operation`).set('Authorization', AUTH)).body).toEqual({ state: 'succeeded' });

        const st = await request(app.getHttpServer()).put(`/api/v1/ibm-broker/bluemix_v1/service_instances/inst-1`).set('Authorization', AUTH).send({ enabled: false });
        expect(st.status).toBe(200);
        expect(st.body.enabled).toBe(false);

        expect((await request(app.getHttpServer()).delete(url).set('Authorization', AUTH)).status).toBe(200);
        expect((await request(app.getHttpServer()).delete(url).set('Authorization', AUTH)).status).toBe(410);
        // Record kept, marked deprovisioned (never deleted).
        const doc = await fb.firestore.collection('ibm_instances').doc('inst-1').get();
        expect(doc.data()?.status).toBe('deprovisioned');
        expect((await request(app.getHttpServer()).put(`${url}/service_bindings/b-2`).set('Authorization', AUTH).send(body)).status).toBe(422);
      });

      it('rejects instance ids that are not safe document ids', async () => {
        const res = await request(app.getHttpServer()).put('/api/v1/ibm-broker/v2/service_instances/..').set('Authorization', AUTH).send(body);
        expect([400, 404]).toContain(res.status);
      });
    });
  });
});

describe('cvToPlainText', () => {
  it('keeps content, drops contact details and hidden sections', () => {
    const text = cvToPlainText(
      { personalInfo: { headline: 'Engineer', summary: '<p>Builds <b>APIs</b></p>', email: 'a@b.c', phone: '123' } as never, sectionOrder: ['s2', 's1'] },
      [
        { id: 's1', type: 'skills', title: 'Skills', isVisible: true, order: 0, items: [{ id: 'x', name: 'Go' }] },
        { id: 's2', type: 'experience', title: 'Experience', isVisible: true, order: 1, items: [{ id: 'y', position: 'Dev', company: 'Acme', isCurrent: true }] },
        { id: 's3', type: 'hobbies', title: 'Hidden', isVisible: false, order: 2, items: [{ id: 'z', name: 'Chess' }] },
      ] as never,
    );
    expect(text).toContain('Summary: Builds APIs');
    expect(text.indexOf('Experience')).toBeLessThan(text.indexOf('Skills'));
    expect(text).toContain('- Dev | Acme');
    expect(text).not.toContain('a@b.c');
    expect(text).not.toContain('Chess');
  });

  it('the OpenAPI servers URL follows PUBLIC_API_URL', () => {
    const doc = agentOpenApi({ PUBLIC_API_URL: 'https://example.test/' } as NodeJS.ProcessEnv);
    expect(doc.servers[0].url).toBe('https://example.test/api/v1');
  });
});
