/**
 * One-time script to create the super admin user.
 * Run with (credentials come from the environment, never from this file):
 *   GOOGLE_APPLICATION_CREDENTIALS=<path to a service-account JSON kept outside Git> \
 *   ADMIN_PASSWORD=<strong one-time password> node scripts/seed-admin.mjs
 */
import admin from 'firebase-admin';

const ADMIN_EMAIL = 'admin@flacroncv.com';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;
if (!ADMIN_PASSWORD || ADMIN_PASSWORD.length < 12) {
  console.error('Set ADMIN_PASSWORD (12+ characters) in the environment.');
  process.exit(1);
}
const ADMIN_NAME = 'Super Admin';

admin.initializeApp({
  credential: admin.credential.applicationDefault(),
  projectId: process.env.FIREBASE_PROJECT_ID || 'flacron-cv',
});

const auth = admin.auth();
const db = admin.firestore();

async function run() {
  let uid;

  // Create or fetch the Firebase Auth user
  try {
    const existing = await auth.getUserByEmail(ADMIN_EMAIL);
    uid = existing.uid;
    console.log(`User already exists: ${uid} — updating password & role`);
    await auth.updateUser(uid, { password: ADMIN_PASSWORD, displayName: ADMIN_NAME, emailVerified: true });
  } catch (e) {
    if (e.code === 'auth/user-not-found') {
      const created = await auth.createUser({
        email: ADMIN_EMAIL,
        password: ADMIN_PASSWORD,
        displayName: ADMIN_NAME,
        emailVerified: true,
      });
      uid = created.uid;
      console.log(`Created Firebase Auth user: ${uid}`);
    } else {
      throw e;
    }
  }

  // Set custom claims
  await auth.setCustomUserClaims(uid, { role: 'super_admin' });
  console.log('Custom claims set: super_admin');

  // Upsert Firestore user document
  const now = new Date();
  await db.collection('users').doc(uid).set({
    uid,
    email: ADMIN_EMAIL,
    displayName: ADMIN_NAME,
    photoURL: null,
    phoneNumber: null,
    role: 'super_admin',
    isActive: true,
    deletedAt: null,
    createdAt: now,
    updatedAt: now,
    lastLoginAt: now,
    welcomeEmailSent: true,
    profile: { firstName: 'Super', lastName: 'Admin', headline: '', bio: '', location: '', website: '', linkedin: '', github: '' },
    preferences: { language: 'en', theme: 'system', emailNotifications: true, marketingEmails: false, defaultCVTemplate: '' },
    subscription: { plan: 'enterprise', status: 'active', stripeCustomerId: null, stripeSubscriptionId: null, currentPeriodEnd: null, cancelAtPeriodEnd: false },
    usage: { cvsCreated: 0, coverLettersCreated: 0, aiCreditsUsed: 0, aiCreditsLimit: 999, exportsThisMonth: 0, lastExportReset: now },
  }, { merge: true });
  console.log('Firestore user document upserted');

  console.log('\n✅ Done!');
  console.log(`   Email:    ${ADMIN_EMAIL}`);
  console.log(`   Password: ${ADMIN_PASSWORD}`);
  console.log(`   Role:     super_admin`);
  process.exit(0);
}

run().catch((err) => { console.error(err); process.exit(1); });
