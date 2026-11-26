const assert = require('node:assert/strict');
const test = require('node:test');

const {
  completeInvitationAcceptance,
} = require('../../lib/invitations/acceptance-flow.ts');

function createOperations(overrides = {}) {
  const calls = {
    signIn: 0,
    signUp: 0,
    accept: 0,
    signOut: 0,
  };

  return {
    calls,
    operations: {
      async signIn() {
        calls.signIn += 1;
        return { failed: false, userId: 'user-1', hasSession: true };
      },
      async signUp() {
        calls.signUp += 1;
        return { failed: false, userId: 'user-1', hasSession: true };
      },
      async accept() {
        calls.accept += 1;
        return { failed: false, organizationId: 'organization-1' };
      },
      async signOut() {
        calls.signOut += 1;
      },
      ...overrides,
    },
  };
}

test('signup without a session remains retryable through the existing-account path', async () => {
  const first = createOperations({
    async signUp() {
      first.calls.signUp += 1;
      return { failed: false, userId: 'user-1', hasSession: false };
    },
  });

  const pending = await completeInvitationAcceptance(null, first.operations);

  assert.deepEqual(pending, { ok: false, reason: 'confirmation_required' });
  assert.deepEqual(first.calls, { signIn: 0, signUp: 1, accept: 0, signOut: 0 });

  const retry = createOperations();
  const accepted = await completeInvitationAcceptance('user-1', retry.operations);

  assert.deepEqual(accepted, { ok: true, organizationId: 'organization-1' });
  assert.deepEqual(retry.calls, { signIn: 1, signUp: 0, accept: 1, signOut: 0 });
});

test('failed atomic acceptance signs out the authenticated account', async () => {
  const flow = createOperations({
    async accept() {
      flow.calls.accept += 1;
      return { failed: true, organizationId: null };
    },
  });

  const result = await completeInvitationAcceptance('user-1', flow.operations);

  assert.deepEqual(result, { ok: false, reason: 'acceptance_failed' });
  assert.deepEqual(flow.calls, { signIn: 1, signUp: 0, accept: 1, signOut: 1 });
});

test('existing account identity mismatch never reaches the membership RPC', async () => {
  const flow = createOperations({
    async signIn() {
      flow.calls.signIn += 1;
      return { failed: false, userId: 'other-user', hasSession: true };
    },
  });

  const result = await completeInvitationAcceptance('user-1', flow.operations);

  assert.deepEqual(result, { ok: false, reason: 'account_mismatch' });
  assert.deepEqual(flow.calls, { signIn: 1, signUp: 0, accept: 0, signOut: 0 });
});
