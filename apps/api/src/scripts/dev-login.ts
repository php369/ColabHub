/**
 * Dev-login token minter (D1/R11)
 * ─────────────────────────────────────────────────────────────────────────────
 * Mints a real access+refresh token pair for an existing test user, signed
 * with this repo's own JWT_SECRET/JWT_REFRESH_SECRET (from apps/api/.env),
 * so the local API server (running against the same .env) accepts it exactly
 * like a normal Google-OAuth session — without ever touching Google OAuth or
 * production. Never run this against a deployed API's secrets.
 *
 * USAGE:
 *   pnpm --filter @srm-portal/api tsx src/scripts/dev-login.ts <email>
 *   pnpm --filter @srm-portal/api tsx src/scripts/dev-login.ts --role student
 *
 * Prints a JSON blob shaped exactly like sessionAuthority.ts's `Session`
 * interface, plus a ready `localStorage.setItem(...)` statement to paste into
 * the browser console (or run via browser automation) on the local frontend
 * dev server (http://localhost:5173) to seed an authenticated session.
 */

import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const META_KEY = 'srm_portal_session';

function parseArgs(): { email?: string; role?: string } {
  const args = process.argv.slice(2);
  const roleIdx = args.indexOf('--role');
  if (roleIdx !== -1) return { role: args[roleIdx + 1] };
  const email = args.find((a) => !a.startsWith('--'));
  return { email };
}

async function main() {
  const { email, role } = parseArgs();
  if (!email && !role) {
    console.error('\n❌  Usage: tsx src/scripts/dev-login.ts <email> | --role <student|faculty|coordinator|admin|view-only>\n');
    process.exit(1);
  }

  const MONGODB_URI = process.env.MONGODB_URI;
  if (!MONGODB_URI) {
    console.error('\n❌  MONGODB_URI is not set in apps/api/.env\n');
    process.exit(1);
  }

  await mongoose.connect(MONGODB_URI);
  const { User } = await import('../models/User');

  let user;
  if (email) {
    user = await User.findOne({ email: email.toLowerCase() });
  } else if (role === 'coordinator') {
    user = await User.findOne({ role: 'faculty', isCoordinator: true });
  } else {
    user = await User.findOne({ role });
  }

  if (!user) {
    console.error(`\n❌  No test user found for ${email ? `email "${email}"` : `role "${role}"`}.\n`);
    await mongoose.disconnect();
    process.exit(1);
  }

  const { generateTokenPair } = await import('../services/jwtService');
  const effectiveRole = user.role === 'faculty' && user.isCoordinator ? 'coordinator' : user.role;

  const { accessToken, refreshToken } = generateTokenPair({
    userId: user._id.toString(),
    email: user.email,
    name: user.name || '',
    role: effectiveRole as any,
  });

  const session = {
    token: accessToken,
    refreshToken,
    user: {
      id: user._id.toString(),
      email: user.email,
      name: user.name,
      role: effectiveRole,
    },
    rememberMe: true,
    lastActivity: Date.now(),
  };

  console.log('\n✅  Dev session minted for:', user.email, `(${effectiveRole})\n`);
  console.log('--- Session JSON ---');
  console.log(JSON.stringify(session, null, 2));
  console.log('\n--- Paste into the browser console on the local frontend origin ---');
  console.log(`localStorage.setItem(${JSON.stringify(META_KEY)}, ${JSON.stringify(JSON.stringify(session))});`);
  console.log('');

  await mongoose.disconnect();
}

main().catch((err) => {
  console.error('\n❌  Script failed:', err.message ?? err);
  mongoose.disconnect();
  process.exit(1);
});
