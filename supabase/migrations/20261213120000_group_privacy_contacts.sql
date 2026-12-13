create table tp_next.group_privacy_contacts (
  group_id uuid primary key references tp_next.groups(id) on delete cascade,
  controller_name text not null check (char_length(btrim(controller_name)) between 1 and 160),
  postal_address text not null check (char_length(btrim(postal_address)) between 1 and 500),
  contact_email text not null check (
    char_length(contact_email) <= 254
    and contact_email ~ '^[^[:space:]@<>]+@[^[:space:]@<>]+$'
  )
);

alter table tp_next.group_privacy_contacts enable row level security;
revoke all on tp_next.group_privacy_contacts from public, anon, authenticated;

create function tp_next.admin_group_privacy_contact(p_group_id uuid)
returns table(controller_name text, postal_address text, contact_email text)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if auth.uid() is null or not exists (
    select 1 from tp_next.admin_group_roster() r where r.group_id = p_group_id
  ) then
    raise exception 'Du har ikke adgang til gruppens kontaktindstillinger.' using errcode = '42501';
  end if;
  return query
    select c.controller_name, c.postal_address, c.contact_email
    from tp_next.group_privacy_contacts c where c.group_id = p_group_id;
end;
$$;

create function tp_next.save_group_privacy_contact(
  p_group_id uuid, p_controller_name text, p_postal_address text, p_contact_email text
)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform tp_next.admin_group_privacy_contact(p_group_id);
  insert into tp_next.group_privacy_contacts(group_id, controller_name, postal_address, contact_email)
  values (p_group_id, btrim(p_controller_name), btrim(p_postal_address), btrim(p_contact_email))
  on conflict (group_id) do update set
    controller_name = excluded.controller_name,
    postal_address = excluded.postal_address,
    contact_email = excluded.contact_email;
end;
$$;

create function public.public_group_privacy_contact(p_group_id uuid)
returns table(group_name text, controller_name text, postal_address text, contact_email text)
language sql stable security definer set search_path = ''
as $$
  select g.name::text, c.controller_name, c.postal_address, c.contact_email
  from tp_next.group_privacy_contacts c
  join tp_next.groups g on g.id = c.group_id
  join tp_next.organizations o on o.id = g.organization_id
  where c.group_id = p_group_id and g.active and o.active;
$$;

revoke all on function tp_next.admin_group_privacy_contact(uuid),
  tp_next.save_group_privacy_contact(uuid, text, text, text),
  public.public_group_privacy_contact(uuid) from public, anon, authenticated;
grant execute on function tp_next.admin_group_privacy_contact(uuid),
  tp_next.save_group_privacy_contact(uuid, text, text, text) to authenticated;
grant execute on function public.public_group_privacy_contact(uuid) to anon, authenticated;
