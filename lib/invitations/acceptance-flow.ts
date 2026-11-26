export type InvitationAuthStepResult = {
  failed: boolean;
  userId: string | null;
  hasSession: boolean;
};

export type InvitationAtomicAcceptanceResult = {
  failed: boolean;
  organizationId: string | null;
};

export type InvitationAcceptanceOperations = {
  signIn: () => Promise<InvitationAuthStepResult>;
  signUp: () => Promise<InvitationAuthStepResult>;
  accept: () => Promise<InvitationAtomicAcceptanceResult>;
  signOut: () => Promise<void>;
};

export type InvitationAcceptanceFlowResult =
  | { ok: true; organizationId: string }
  | {
      ok: false;
      reason:
        | 'sign_in_failed'
        | 'sign_up_failed'
        | 'account_mismatch'
        | 'confirmation_required'
        | 'acceptance_failed';
    };

export async function completeInvitationAcceptance(
  existingProfileId: string | null,
  operations: InvitationAcceptanceOperations,
): Promise<InvitationAcceptanceFlowResult> {
  const authentication = existingProfileId
    ? await operations.signIn()
    : await operations.signUp();

  if (authentication.failed || !authentication.userId) {
    return {
      ok: false,
      reason: existingProfileId ? 'sign_in_failed' : 'sign_up_failed',
    };
  }

  if (existingProfileId && authentication.userId !== existingProfileId) {
    return { ok: false, reason: 'account_mismatch' };
  }

  if (!authentication.hasSession) {
    return { ok: false, reason: 'confirmation_required' };
  }

  const acceptance = await operations.accept();
  if (acceptance.failed || !acceptance.organizationId) {
    await operations.signOut();
    return { ok: false, reason: 'acceptance_failed' };
  }

  return { ok: true, organizationId: acceptance.organizationId };
}
