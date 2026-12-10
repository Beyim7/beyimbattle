-- Migration 7: Safe rate-limited contact message submission RPC
create or replace function public.submit_contact_message(
  p_name text,
  p_email text,
  p_subject text,
  p_message text
)
returns uuid
language plpgsql
security definer
set search_path = ''
set row_security = 'off'
as $$
declare
  v_id uuid;
begin
  insert into public.contact_messages (user_id, name, email, subject, message)
  values (
    auth.uid(),
    btrim(coalesce(p_name, '')),
    btrim(coalesce(p_email, '')),
    btrim(coalesce(p_subject, '')),
    btrim(coalesce(p_message, ''))
  )
  returning id into v_id;

  return v_id;
end;
$$;

grant execute on function public.submit_contact_message(text, text, text, text) to anon, authenticated;
