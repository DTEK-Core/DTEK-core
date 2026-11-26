-- Migration 027: atomic invitation acceptance
-- Security & Stabilization Gate — STAB-02

BEGIN;

CREATE OR REPLACE FUNCTION public.accept_invitation_atomic(
    p_token text,
    p_full_name text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
    v_actor_id uuid := auth.uid();
    v_token text := lower(btrim(COALESCE(p_token, '')));
    v_full_name text := regexp_replace(
        COALESCE(p_full_name, ''),
        '^[[:space:]]+|[[:space:]]+$',
        '',
        'g'
    );
    v_auth_email text;
    v_email_confirmed_at timestamptz;
    v_profile public.profiles%ROWTYPE;
    v_invitation public.invitations%ROWTYPE;
BEGIN
    IF v_actor_id IS NULL THEN
        RAISE EXCEPTION USING
            ERRCODE = '42501',
            MESSAGE = 'invitation_acceptance_denied';
    END IF;

    IF v_token !~ '^[0-9a-f]{64}$' THEN
        RAISE EXCEPTION USING
            ERRCODE = '22023',
            MESSAGE = 'invalid_invitation_token';
    END IF;

    IF v_full_name = '' OR char_length(v_full_name) > 201 THEN
        RAISE EXCEPTION USING
            ERRCODE = '22023',
            MESSAGE = 'invalid_profile_name';
    END IF;

    SELECT u.email, u.email_confirmed_at
    INTO v_auth_email, v_email_confirmed_at
    FROM auth.users AS u
    WHERE u.id = v_actor_id
    FOR SHARE;

    IF NOT FOUND
       OR v_auth_email IS NULL
       OR v_email_confirmed_at IS NULL THEN
        RAISE EXCEPTION USING
            ERRCODE = '42501',
            MESSAGE = 'invitation_acceptance_denied';
    END IF;

    SELECT p.*
    INTO v_profile
    FROM public.profiles AS p
    WHERE p.id = v_actor_id
    FOR UPDATE;

    IF NOT FOUND
       OR v_profile.status NOT IN ('active', 'invited')
       OR v_profile.role = 'owner'
       OR lower(v_profile.email) IS DISTINCT FROM lower(v_auth_email) THEN
        RAISE EXCEPTION USING
            ERRCODE = '42501',
            MESSAGE = 'invitation_acceptance_denied';
    END IF;

    SELECT i.*
    INTO v_invitation
    FROM public.invitations AS i
    WHERE i.token = v_token
    FOR UPDATE;

    IF NOT FOUND
       OR lower(v_invitation.email) IS DISTINCT FROM lower(v_auth_email) THEN
        RAISE EXCEPTION USING
            ERRCODE = '42501',
            MESSAGE = 'invitation_acceptance_denied';
    END IF;

    IF v_invitation.status = 'accepted' THEN
        IF v_profile.status = 'active'
           AND v_profile.organization_id = v_invitation.organization_id THEN
            RETURN v_invitation.organization_id;
        END IF;

        RAISE EXCEPTION USING
            ERRCODE = '42501',
            MESSAGE = 'invitation_acceptance_denied';
    END IF;

    IF v_invitation.status <> 'pending'
       OR v_invitation.expires_at <= now()
       OR (
            v_profile.organization_id IS NOT NULL
            AND v_profile.organization_id <> v_invitation.organization_id
       ) THEN
        RAISE EXCEPTION USING
            ERRCODE = '42501',
            MESSAGE = 'invitation_acceptance_denied';
    END IF;

    UPDATE public.profiles
    SET full_name = v_full_name,
        organization_id = v_invitation.organization_id,
        role = v_invitation.role,
        status = 'active'
    WHERE id = v_actor_id;

    UPDATE public.invitations
    SET status = 'accepted'
    WHERE id = v_invitation.id
      AND status = 'pending';

    IF NOT FOUND THEN
        RAISE EXCEPTION USING
            ERRCODE = '40001',
            MESSAGE = 'invitation_acceptance_conflict';
    END IF;

    INSERT INTO public.security_events (
        organization_id,
        actor_id,
        actor_email,
        event_type,
        target_type,
        target_id,
        metadata
    ) VALUES (
        v_invitation.organization_id,
        v_actor_id,
        v_auth_email,
        'invitation.accepted',
        'invitation',
        v_invitation.id::text,
        jsonb_build_object(
            'email', v_invitation.email,
            'role', v_invitation.role
        )
    );

    RETURN v_invitation.organization_id;
END;
$$;

REVOKE ALL ON FUNCTION public.accept_invitation_atomic(text, text)
FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.accept_invitation_atomic(text, text)
TO authenticated;

COMMIT;
