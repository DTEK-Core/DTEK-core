'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { getCurrentUserContext } from '@/lib/supabase/auth';
import { AcceptInvitationSchema, InviteSchema } from '@/lib/validation/schemas';
import { createServiceClient } from '@/lib/supabase/service';
import { createSecurityEvent } from '@/lib/security/audit';
import { isValidInvitationToken } from '@/lib/invitations/token';
import { completeInvitationAcceptance } from '@/lib/invitations/acceptance-flow';

interface CallerProfile {
  id: string;
  email: string | null;
  role: string | null;
  organization_id: string | null;
}

interface InvitationRow {
  id: string;
  email: string;
  role: string;
  organization_id: string;
  status: string;
  expires_at: string;
}

type SendInvitationResult = {
  error?: string;
  inviteUrl?: string;
  email?: string;
  role?: string;
  status?: 'created' | 'existing' | 'expired';
};

const ACCOUNT_ACCESS_DENIED_MESSAGE =
  'Доступ к аккаунту приостановлен. Обратитесь к администратору организации.';

async function getCallerProfile(): Promise<CallerProfile | null> {
  const context = await getCurrentUserContext();
  const profile = context?.profile as CallerProfile | null;
  if (!profile) return null;
  return { ...profile, email: profile.email ?? null };
}

function buildInviteUrl(token: string): string | null {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL;
  if (!appUrl) return null;

  try {
    const baseUrl = new URL(appUrl);
    if (baseUrl.protocol !== 'http:' && baseUrl.protocol !== 'https:') return null;
    return new URL(`/invite/${token}`, baseUrl).toString();
  } catch {
    return null;
  }
}

export async function sendInvitation(
  email: string,
  role: string,
  createNewExpired = false,
): Promise<SendInvitationResult> {
  const caller = await getCallerProfile();
  if (!caller?.organization_id) return { error: 'Нет активной организации' };
  if (caller.role !== 'owner') return { error: 'Только владелец может отправлять приглашения' };

  const parsed = InviteSchema.safeParse({ email, role });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? 'Некорректные данные' };
  }

  const supabase = await createClient();
  const normalizedEmail = parsed.data.email.toLowerCase();

  const { data: existingRaw, error: existingError } = await supabase
    .from('invitations')
    .select('token, email, role, status, expires_at')
    .eq('organization_id', caller.organization_id)
    .eq('email', normalizedEmail)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (existingError) {
    return { error: 'Не удалось проверить активные приглашения. Попробуйте ещё раз.' };
  }

  const existing = existingRaw as unknown as (
    { token: string; email: string; role: string; status: string; expires_at: string } | null
  );

  if (existing?.status === 'pending') {
    const expired = new Date(existing.expires_at) < new Date();

    if (!expired) {
      const inviteUrl = buildInviteUrl(existing.token);
      if (!inviteUrl) return { error: 'NEXT_PUBLIC_APP_URL не настроен' };

      return {
        inviteUrl,
        email: existing.email,
        role: existing.role,
        status: 'existing',
      };
    }

    if (!createNewExpired) {
      return {
        email: existing.email,
        role: existing.role,
        status: 'expired',
      };
    }
  }

  const { data: invRaw, error } = await supabase
    .from('invitations')
    .insert({
      email:           normalizedEmail,
      role:            parsed.data.role,
      organization_id: caller.organization_id,
      invited_by:      caller.id,
    } as never)
    .select('token')
    .single();

  if (error) {
    if (error.code === '23505') return { error: 'Приглашение для этого email уже отправлено' };
    return { error: 'Не удалось отправить приглашение. Попробуйте ещё раз.' };
  }

  const inv = invRaw as unknown as { token: string } | null;
  if (!inv?.token) return { error: 'Не удалось создать ссылку приглашения' };

  const inviteUrl = buildInviteUrl(inv.token);
  if (!inviteUrl) return { error: 'NEXT_PUBLIC_APP_URL не настроен' };

  await createSecurityEvent({
    organizationId: caller.organization_id,
    actorId:        caller.id,
    actorEmail:     caller.email ?? undefined,
    eventType:      'invitation.sent',
    targetType:     'invitation',
    metadata:       { email: normalizedEmail, role: parsed.data.role },
  });

  revalidatePath('/users');
  return {
    inviteUrl,
    email: normalizedEmail,
    role: parsed.data.role,
    status: 'created',
  };
}

export async function revokeInvitation(invitationId: string): Promise<{ error?: string }> {
  const caller = await getCallerProfile();
  if (!caller?.organization_id) return { error: 'Нет активной организации' };
  if (caller.role !== 'owner' && caller.role !== 'admin') return { error: 'Нет прав' };

  const service = createServiceClient();

  const { data: invRaw } = await service
    .from('invitations')
    .select('email')
    .eq('id', invitationId)
    .eq('organization_id', caller.organization_id)
    .single();

  const inv = invRaw as unknown as { email: string } | null;

  const { data: revokedRaw, error } = await service
    .from('invitations')
    .update({ status: 'expired' } as never)
    .eq('id', invitationId)
    .eq('organization_id', caller.organization_id)
    .eq('status', 'pending')
    .select('id')
    .maybeSingle();

  if (error) return { error: 'Не удалось отозвать приглашение. Попробуйте ещё раз.' };
  if (!revokedRaw) return { error: 'Активное приглашение не найдено' };

  await createSecurityEvent({
    organizationId: caller.organization_id,
    actorId:        caller.id,
    actorEmail:     caller.email ?? undefined,
    eventType:      'invitation.cancelled',
    targetType:     'invitation',
    targetId:       invitationId,
    metadata:       { email: inv?.email },
  });

  revalidatePath('/users');
  return {};
}

export async function acceptInvitation(
  token: string,
  firstName: string,
  lastName: string,
  password: string,
): Promise<{ error?: string }> {
  if (!isValidInvitationToken(token)) {
    return { error: 'Приглашение недействительно или срок действия истёк' };
  }

  const parsed = AcceptInvitationSchema.safeParse({ firstName, lastName, password });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? 'Некорректные данные' };
  }

  const service = createServiceClient();

  const { data: invRaw } = await service
    .from('invitations')
    .select('id, email, role, organization_id, status, expires_at')
    .eq('token', token)
    .single();

  const inv = invRaw as unknown as InvitationRow | null;

  if (
    !inv
    || (inv.status !== 'pending' && inv.status !== 'accepted')
    || (inv.status === 'pending' && new Date(inv.expires_at) < new Date())
  ) {
    return { error: 'Приглашение недействительно или срок действия истёк' };
  }

  const supabase = await createClient();

  const { data: existingProfileRaw, error: existingProfileError } = await service
    .from('profiles')
    .select('id, status')
    .eq('email', inv.email)
    .limit(1)
    .maybeSingle();

  if (existingProfileError) {
    return { error: 'Не удалось проверить аккаунт. Попробуйте ещё раз.' };
  }

  const existingProfile = existingProfileRaw as unknown as (
    { id: string; status: string } | null
  );

  if (existingProfile?.status === 'blocked') {
    return { error: ACCOUNT_ACCESS_DENIED_MESSAGE };
  }

  const fullName = `${parsed.data.firstName} ${parsed.data.lastName}`.trim();
  const result = await completeInvitationAcceptance(existingProfile?.id ?? null, {
    signIn: async () => {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: inv.email,
        password: parsed.data.password,
      });
      return {
        failed: Boolean(error),
        userId: data.user?.id ?? null,
        hasSession: Boolean(data.session),
      };
    },
    signUp: async () => {
      const { data, error } = await supabase.auth.signUp({
        email: inv.email,
        password: parsed.data.password,
        options: { data: { full_name: fullName } },
      });
      return {
        failed: Boolean(error),
        userId: data.user?.id ?? null,
        hasSession: Boolean(data.session),
      };
    },
    accept: async () => {
      const { data, error } = await supabase.rpc(
        'accept_invitation_atomic' as never,
        { p_token: token, p_full_name: fullName } as never,
      );
      return {
        failed: Boolean(error),
        organizationId: typeof data === 'string' ? data : null,
      };
    },
    signOut: async () => {
      await supabase.auth.signOut({ scope: 'global' });
    },
  });

  if (!result.ok) {
    if (result.reason === 'sign_in_failed') {
      return { error: 'Неверный пароль для существующего аккаунта' };
    }
    if (result.reason === 'sign_up_failed') {
      return { error: 'Не удалось создать аккаунт. Попробуйте ещё раз.' };
    }
    if (result.reason === 'account_mismatch') {
      return { error: 'Не удалось подтвердить аккаунт' };
    }
    if (result.reason === 'confirmation_required') {
      return {
        error: 'Подтвердите email, затем повторно откройте приглашение и войдите с созданным паролем.',
      };
    }
    return { error: 'Не удалось завершить принятие приглашения' };
  }

  redirect('/dashboard');
}
