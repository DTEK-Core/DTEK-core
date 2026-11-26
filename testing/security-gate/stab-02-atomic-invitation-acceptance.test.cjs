const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { createClient } = require('@supabase/supabase-js');

function getLocalSupabaseStatus() {
  const cli = path.resolve('node_modules/.bin/supabase');
  const output = execFileSync(cli, ['status', '-o', 'json'], {
    cwd: path.resolve('.'),
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const start = output.indexOf('{');
  const end = output.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('Local Supabase status is unavailable');
  return JSON.parse(output.slice(start, end + 1));
}

function createTestClient(url, key) {
  return createClient(url, key, {
    auth: {
      autoRefreshToken: false,
      detectSessionInUrl: false,
      persistSession: false,
    },
  });
}

function getLocalDatabaseContainer() {
  const config = readFileSync(path.resolve('supabase/config.toml'), 'utf8');
  const projectId = config.match(/^project_id\s*=\s*"([^"]+)"/m)?.[1];
  if (!projectId) throw new Error('Local Supabase project_id is unavailable');
  const expectedContainer = `supabase_db_${projectId}`;
  const output = execFileSync(
    'docker',
    ['ps', '--filter', `name=${expectedContainer}`, '--format', '{{.Names}}'],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
  ).trim();
  if (!output.split('\n').includes(expectedContainer)) {
    throw new Error('Local Supabase database container is unavailable');
  }
  return expectedContainer;
}

function runFixtureSql(container, sql) {
  return execFileSync(
    'docker',
    ['exec', '-i', container, 'psql', '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-At'],
    { input: sql, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] },
  ).trim();
}

async function createFixtureUser(admin, suffix, name) {
  const email = `stab02-${name}-${suffix}@example.test`;
  const password = `Stab02-${suffix}-Pass!`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: name },
  });
  assert.ifError(error);
  assert.ok(data.user);
  return { id: data.user.id, email, password };
}

async function signIn(url, anonKey, fixture) {
  const client = createTestClient(url, anonKey);
  const { error } = await client.auth.signInWithPassword({
    email: fixture.email,
    password: fixture.password,
  });
  assert.ifError(error);
  return client;
}

function token() {
  return randomBytes(32).toString('hex');
}

function insertInvitation(container, organizationId, email, role = 'analyst', options = {}) {
  const invitationToken = token();
  const status = options.status ?? 'pending';
  const expiresAt = options.expired ? "now() - interval '1 hour'" : "now() + interval '7 days'";
  const id = runFixtureSql(container, `
    INSERT INTO invitations (organization_id, email, role, token, status, expires_at)
    VALUES (
      '${organizationId}'::uuid,
      '${email}',
      '${role}',
      '${invitationToken}',
      '${status}',
      ${expiresAt}
    )
    RETURNING id;
  `).split('\n').find((value) => /^[0-9a-f-]{36}$/i.test(value));
  if (!id) throw new Error('Invitation fixture ID is unavailable');
  return { id, token: invitationToken };
}

test('STAB-02 accepts invitations with one idempotent atomic membership transition', async (t) => {
  const status = getLocalSupabaseStatus();
  const admin = createTestClient(status.API_URL, status.SERVICE_ROLE_KEY);
  const anon = createTestClient(status.API_URL, status.ANON_KEY);
  const container = getLocalDatabaseContainer();
  const suffix = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const fixtures = {};
  const organizationIds = [];
  const auditFailureFunction = `stab02_${Date.now()}_audit_failure`;
  const auditFailureTrigger = `${auditFailureFunction}_trigger`;

  t.after(async () => {
    let cleanupError = null;
    try {
      const userIds = Object.values(fixtures).map((fixture) => `'${fixture.id}'::uuid`).join(', ');
      runFixtureSql(container, `
        DROP TRIGGER IF EXISTS ${auditFailureTrigger} ON public.security_events;
        DROP FUNCTION IF EXISTS public.${auditFailureFunction}();
        DELETE FROM security_events WHERE actor_id IN (${userIds});
        DELETE FROM invitations WHERE organization_id IN (${organizationIds.map((id) => `'${id}'::uuid`).join(', ')});
        UPDATE profiles
        SET organization_id = NULL, role = 'viewer', status = 'active'
        WHERE id IN (${userIds});
        DELETE FROM trust_factor_config WHERE organization_id IN (${organizationIds.map((id) => `'${id}'::uuid`).join(', ')});
        DELETE FROM organizations WHERE id IN (${organizationIds.map((id) => `'${id}'::uuid`).join(', ')});
      `);
    } catch (error) {
      cleanupError = error;
    }
    for (const fixture of Object.values(fixtures)) {
      const { error } = await admin.auth.admin.deleteUser(fixture.id);
      if (error) cleanupError ||= error;
    }
    if (cleanupError) throw cleanupError;
  });

  for (const name of [
    'owner-a',
    'owner-b',
    'success',
    'race',
    'cross-tenant',
    'same-tenant',
    'blocked',
    'invited',
    'mismatch',
    'stale-profile',
    'expired',
    'revoked',
    'confirmation-retry',
    'rollback',
  ]) {
    fixtures[name] = await createFixtureUser(admin, suffix, name);
  }

  const orgRows = runFixtureSql(container, `
    INSERT INTO organizations (name, short_name, size, owner_id)
    VALUES
      ('STAB-02 Org A ${suffix}', 'STAB-02 A', 'small', '${fixtures['owner-a'].id}'::uuid),
      ('STAB-02 Org B ${suffix}', 'STAB-02 B', 'small', '${fixtures['owner-b'].id}'::uuid)
    RETURNING id;
  `).split('\n').filter((value) => /^[0-9a-f-]{36}$/i.test(value));
  assert.equal(orgRows.length, 2);
  organizationIds.push(...orgRows);
  const [orgA, orgB] = orgRows;

  runFixtureSql(container, `
    UPDATE profiles SET organization_id = '${orgA}'::uuid, role = 'owner'
    WHERE id = '${fixtures['owner-a'].id}'::uuid;
    UPDATE profiles SET organization_id = '${orgB}'::uuid, role = 'owner'
    WHERE id = '${fixtures['owner-b'].id}'::uuid;
    UPDATE profiles SET organization_id = '${orgB}'::uuid, role = 'analyst'
    WHERE id = '${fixtures['cross-tenant'].id}'::uuid;
    UPDATE profiles SET organization_id = '${orgA}'::uuid, role = 'viewer'
    WHERE id = '${fixtures['same-tenant'].id}'::uuid;
    UPDATE profiles SET status = 'invited'
    WHERE id = '${fixtures.invited.id}'::uuid;
    INSERT INTO trust_factor_config (organization_id) VALUES ('${orgA}'::uuid), ('${orgB}'::uuid);
  `);

  const clients = {};
  for (const name of Object.keys(fixtures)) {
    clients[name] = await signIn(status.API_URL, status.ANON_KEY, fixtures[name]);
  }
  runFixtureSql(container, `
    UPDATE profiles SET status = 'blocked' WHERE id = '${fixtures.blocked.id}'::uuid;
  `);

  const successInvitation = insertInvitation(container, orgA, fixtures.success.email, 'admin');
  const success = await clients.success.rpc('accept_invitation_atomic', {
    p_token: successInvitation.token,
    p_full_name: 'Успешный Пользователь',
  });
  assert.ifError(success.error);
  assert.equal(success.data, orgA);
  assert.equal(
    runFixtureSql(container, `
      SELECT organization_id || '|' || role || '|' || status || '|' || full_name
      FROM profiles WHERE id = '${fixtures.success.id}'::uuid;
    `),
    `${orgA}|admin|active|Успешный Пользователь`,
  );
  assert.equal(
    runFixtureSql(container, `SELECT status FROM invitations WHERE id = '${successInvitation.id}'::uuid;`),
    'accepted',
  );
  assert.equal(
    runFixtureSql(container, `
      SELECT count(*) FROM security_events
      WHERE actor_id = '${fixtures.success.id}'::uuid
        AND event_type = 'invitation.accepted';
    `),
    '1',
  );

  const repeated = await clients.success.rpc('accept_invitation_atomic', {
    p_token: successInvitation.token,
    p_full_name: 'Имя Не Должно Измениться',
  });
  assert.ifError(repeated.error);
  assert.equal(repeated.data, orgA);
  assert.equal(
    runFixtureSql(container, `SELECT full_name FROM profiles WHERE id = '${fixtures.success.id}'::uuid;`),
    'Успешный Пользователь',
  );
  assert.equal(
    runFixtureSql(container, `
      SELECT count(*) FROM security_events
      WHERE actor_id = '${fixtures.success.id}'::uuid
        AND event_type = 'invitation.accepted';
    `),
    '1',
  );

  const raceInvitation = insertInvitation(container, orgA, fixtures.race.email, 'viewer');
  const raceResults = await Promise.all([
    clients.race.rpc('accept_invitation_atomic', {
      p_token: raceInvitation.token,
      p_full_name: 'Race User',
    }),
    clients.race.rpc('accept_invitation_atomic', {
      p_token: raceInvitation.token,
      p_full_name: 'Race User',
    }),
  ]);
  assert.equal(raceResults.filter((result) => result.error).length, 0);
  assert.equal(
    runFixtureSql(container, `
      SELECT count(*) FROM security_events
      WHERE actor_id = '${fixtures.race.id}'::uuid
        AND event_type = 'invitation.accepted';
    `),
    '1',
  );

  const invitedInvitation = insertInvitation(container, orgA, fixtures.invited.email, 'analyst');
  const invited = await clients.invited.rpc('accept_invitation_atomic', {
    p_token: invitedInvitation.token,
    p_full_name: 'Invited User',
  });
  assert.ifError(invited.error);
  assert.equal(
    runFixtureSql(container, `SELECT status FROM profiles WHERE id = '${fixtures.invited.id}'::uuid;`),
    'active',
  );

  const sameTenantInvitation = insertInvitation(
    container,
    orgA,
    fixtures['same-tenant'].email,
    'admin',
  );
  const sameTenant = await clients['same-tenant'].rpc('accept_invitation_atomic', {
    p_token: sameTenantInvitation.token,
    p_full_name: 'Same Tenant User',
  });
  assert.ifError(sameTenant.error);
  assert.equal(
    runFixtureSql(container, `
      SELECT organization_id || '|' || role || '|' || status
      FROM profiles WHERE id = '${fixtures['same-tenant'].id}'::uuid;
    `),
    `${orgA}|admin|active`,
  );

  const crossInvitation = insertInvitation(container, orgA, fixtures['cross-tenant'].email);
  const crossTenant = await clients['cross-tenant'].rpc('accept_invitation_atomic', {
    p_token: crossInvitation.token,
    p_full_name: 'Cross Tenant',
  });
  assert.ok(crossTenant.error);
  assert.equal(
    runFixtureSql(container, `SELECT status FROM invitations WHERE id = '${crossInvitation.id}'::uuid;`),
    'pending',
  );
  assert.equal(
    runFixtureSql(container, `SELECT organization_id FROM profiles WHERE id = '${fixtures['cross-tenant'].id}'::uuid;`),
    orgB,
  );

  const ownerInvitation = insertInvitation(container, orgA, fixtures['owner-a'].email, 'viewer');
  const ownerAttempt = await clients['owner-a'].rpc('accept_invitation_atomic', {
    p_token: ownerInvitation.token,
    p_full_name: 'Owner A',
  });
  assert.ok(ownerAttempt.error);

  const blockedInvitation = insertInvitation(container, orgA, fixtures.blocked.email);
  const blockedAttempt = await clients.blocked.rpc('accept_invitation_atomic', {
    p_token: blockedInvitation.token,
    p_full_name: 'Blocked User',
  });
  assert.ok(blockedAttempt.error);

  const mismatchInvitation = insertInvitation(container, orgA, fixtures.expired.email);
  const mismatchAttempt = await clients.mismatch.rpc('accept_invitation_atomic', {
    p_token: mismatchInvitation.token,
    p_full_name: 'Wrong Email',
  });
  assert.ok(mismatchAttempt.error);

  const staleProfileInvitation = insertInvitation(
    container,
    orgA,
    'stale-profile-target@example.test',
  );
  runFixtureSql(container, `
    UPDATE profiles SET email = 'stale-profile-target@example.test'
    WHERE id = '${fixtures['stale-profile'].id}'::uuid;
  `);
  const staleProfileAttempt = await clients['stale-profile'].rpc('accept_invitation_atomic', {
    p_token: staleProfileInvitation.token,
    p_full_name: 'Stale Profile Email',
  });
  assert.ok(staleProfileAttempt.error);
  assert.equal(
    runFixtureSql(container, `SELECT status FROM invitations WHERE id = '${staleProfileInvitation.id}'::uuid;`),
    'pending',
  );

  const expiredInvitation = insertInvitation(container, orgA, fixtures.expired.email, 'analyst', { expired: true });
  const expiredAttempt = await clients.expired.rpc('accept_invitation_atomic', {
    p_token: expiredInvitation.token,
    p_full_name: 'Expired User',
  });
  assert.ok(expiredAttempt.error);

  const revokedInvitation = insertInvitation(
    container,
    orgA,
    fixtures.revoked.email,
    'analyst',
    { status: 'expired' },
  );
  const revokedAttempt = await clients.revoked.rpc('accept_invitation_atomic', {
    p_token: revokedInvitation.token,
    p_full_name: 'Revoked User',
  });
  assert.ok(revokedAttempt.error);
  assert.equal(
    runFixtureSql(container, `SELECT organization_id IS NULL FROM profiles WHERE id = '${fixtures.revoked.id}'::uuid;`),
    't',
  );

  const malformedAttempt = await clients.revoked.rpc('accept_invitation_atomic', {
    p_token: 'not-a-valid-token',
    p_full_name: 'Malformed Token',
  });
  assert.ok(malformedAttempt.error);
  assert.equal(
    runFixtureSql(container, `SELECT organization_id IS NULL FROM profiles WHERE id = '${fixtures.revoked.id}'::uuid;`),
    't',
  );

  const confirmationInvitation = insertInvitation(
    container,
    orgA,
    fixtures['confirmation-retry'].email,
  );
  runFixtureSql(container, `
    UPDATE auth.users SET email_confirmed_at = NULL
    WHERE id = '${fixtures['confirmation-retry'].id}'::uuid;
  `);
  const unconfirmedAttempt = await clients['confirmation-retry'].rpc('accept_invitation_atomic', {
    p_token: confirmationInvitation.token,
    p_full_name: 'Confirmation Retry',
  });
  assert.ok(unconfirmedAttempt.error);
  assert.equal(
    runFixtureSql(container, `SELECT status FROM invitations WHERE id = '${confirmationInvitation.id}'::uuid;`),
    'pending',
  );
  runFixtureSql(container, `
    UPDATE auth.users SET email_confirmed_at = now()
    WHERE id = '${fixtures['confirmation-retry'].id}'::uuid;
  `);
  const confirmedRetry = await clients['confirmation-retry'].rpc('accept_invitation_atomic', {
    p_token: confirmationInvitation.token,
    p_full_name: 'Confirmation Retry',
  });
  assert.ifError(confirmedRetry.error);
  assert.equal(confirmedRetry.data, orgA);

  const anonymousAttempt = await anon.rpc('accept_invitation_atomic', {
    p_token: token(),
    p_full_name: 'Anonymous User',
  });
  assert.ok(anonymousAttempt.error);

  const serviceRoleAttempt = await admin.rpc('accept_invitation_atomic', {
    p_token: token(),
    p_full_name: 'Service User',
  });
  assert.ok(serviceRoleAttempt.error);

  const rollbackInvitation = insertInvitation(container, orgA, fixtures.rollback.email, 'admin');
  runFixtureSql(container, `
    CREATE OR REPLACE FUNCTION public.${auditFailureFunction}()
    RETURNS trigger
    LANGUAGE plpgsql
    AS $$
    BEGIN
      IF NEW.actor_id = '${fixtures.rollback.id}'::uuid
         AND NEW.event_type = 'invitation.accepted' THEN
        RAISE EXCEPTION 'stab02_forced_audit_failure';
      END IF;
      RETURN NEW;
    END;
    $$;
    CREATE TRIGGER ${auditFailureTrigger}
      BEFORE INSERT ON public.security_events
      FOR EACH ROW EXECUTE FUNCTION public.${auditFailureFunction}();
  `);
  const rollbackAttempt = await clients.rollback.rpc('accept_invitation_atomic', {
    p_token: rollbackInvitation.token,
    p_full_name: 'Rollback User',
  });
  assert.ok(rollbackAttempt.error);
  assert.equal(
    runFixtureSql(container, `
      SELECT organization_id IS NULL || '|' || role || '|' || status
      FROM profiles WHERE id = '${fixtures.rollback.id}'::uuid;
    `),
    'true|viewer|active',
  );
  assert.equal(
    runFixtureSql(container, `SELECT status FROM invitations WHERE id = '${rollbackInvitation.id}'::uuid;`),
    'pending',
  );

  const actionSource = readFileSync(path.resolve('lib/actions/invitations.ts'), 'utf8');
  const acceptSource = actionSource.slice(actionSource.indexOf('export async function acceptInvitation'));
  assert.match(acceptSource, /\.rpc\(\s*['"]accept_invitation_atomic['"]/);
  assert.doesNotMatch(acceptSource, /\.from\(\s*['"]profiles['"]\s*\)[\s\S]*?\.update\(/);
  assert.doesNotMatch(acceptSource, /\.from\(\s*['"]invitations['"]\s*\)[\s\S]*?\.update\(/);
  assert.doesNotMatch(acceptSource, /createSecurityEvent\(/);
});
