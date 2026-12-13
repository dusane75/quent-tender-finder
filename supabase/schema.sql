-- Tender Finder database — lives in the shared "bidprompt" Supabase project next to HotLine (hl_) and FeedSurge (ao_).
-- Every table and function starts with tf_ so nothing clashes with the other apps.
-- Every business only sees its own data (row level security).
-- Logins (auth.users) are shared with the other bidprompt apps, so deleting a Tender Finder account
-- removes only Tender Finder data, never the login itself.

-- Private settings (never readable from the browser): admin_emails, job_secret
create table if not exists public.tf_config (
  key text primary key,
  value text not null
);
alter table public.tf_config enable row level security;
-- no policies: only security-definer functions can read it

create or replace function public.tf_is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from tf_config
    where key = 'admin_emails'
      and lower(coalesce(auth.jwt()->>'email','')) = any (string_to_array(lower(replace(value,' ','')), ','))
  );
$$;

-- Business profile
create table if not exists public.tf_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  business_name text not null,
  owner_name text,
  phone text,
  wa_phone text,
  whatsapp_alerts boolean not null default true,
  address text,
  states text[] not null default '{Maharashtra}',
  districts text[] not null default '{}',
  keywords text[] not null default '{}',
  min_value numeric default 0,
  max_value numeric,
  language text not null default 'mr' check (language in ('mr','hi','en')),
  business_type text,
  years_experience int,
  annual_turnover numeric,
  past_works text,
  registrations text,
  documents_held text[] not null default '{}',
  gstin text,
  pan text,
  udyam text,
  email_alerts boolean not null default true,
  consent_at timestamptz not null default now(),
  trial_ends_at timestamptz not null default now() + interval '30 days',
  plan text not null default 'trial',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists tf_profiles_wa_idx on public.tf_profiles (wa_phone);
alter table public.tf_profiles enable row level security;
drop policy if exists "tf own profile select" on public.tf_profiles;
drop policy if exists "tf own profile insert" on public.tf_profiles;
drop policy if exists "tf own profile update" on public.tf_profiles;
drop policy if exists "tf own profile delete" on public.tf_profiles;
create policy "tf own profile select" on public.tf_profiles for select using (id = (select auth.uid()));
create policy "tf own profile insert" on public.tf_profiles for insert with check (id = (select auth.uid()));
create policy "tf own profile update" on public.tf_profiles for update using (id = (select auth.uid())) with check (id = (select auth.uid()));
create policy "tf own profile delete" on public.tf_profiles for delete using (id = (select auth.uid()));

-- Tenders (public library + private uploads)
create table if not exists public.tf_tenders (
  id uuid primary key default gen_random_uuid(),
  is_public boolean not null default false,
  source text not null default 'upload',
  created_by uuid references auth.users(id) on delete set null,
  title text not null,
  organisation text,
  location text,
  state text,
  district text,
  tender_ref text,
  url text,
  value numeric,
  emd numeric,
  fee numeric,
  published_on date,
  closing_at timestamptz,
  work_description text,
  eligibility jsonb not null default '[]',
  documents jsonb not null default '[]',
  keywords text[] not null default '{}',
  raw_text text,
  file_path text,
  created_at timestamptz not null default now()
);
create index if not exists tf_tenders_closing_idx on public.tf_tenders (closing_at);
create index if not exists tf_tenders_created_by_idx on public.tf_tenders (created_by);
alter table public.tf_tenders enable row level security;
drop policy if exists "tf see public or own tenders" on public.tf_tenders;
drop policy if exists "tf add own tenders" on public.tf_tenders;
drop policy if exists "tf edit own tenders" on public.tf_tenders;
drop policy if exists "tf delete own tenders" on public.tf_tenders;
create policy "tf see public or own tenders" on public.tf_tenders for select
  using (is_public or created_by = (select auth.uid()));
create policy "tf add own tenders" on public.tf_tenders for insert
  with check (created_by = (select auth.uid()) and (is_public = false or public.tf_is_admin()));
create policy "tf edit own tenders" on public.tf_tenders for update
  using (created_by = (select auth.uid()) or (is_public and public.tf_is_admin()));
create policy "tf delete own tenders" on public.tf_tenders for delete
  using (created_by = (select auth.uid()) or (is_public and public.tf_is_admin()));

-- Cached AI summaries per language
create table if not exists public.tf_tender_summaries (
  tender_id uuid references public.tf_tenders(id) on delete cascade,
  language text not null,
  summary jsonb not null,
  created_at timestamptz not null default now(),
  primary key (tender_id, language)
);
alter table public.tf_tender_summaries enable row level security;
drop policy if exists "tf see summaries" on public.tf_tender_summaries;
drop policy if exists "tf add summaries" on public.tf_tender_summaries;
drop policy if exists "tf update summaries" on public.tf_tender_summaries;
create policy "tf see summaries" on public.tf_tender_summaries for select
  using (exists (select 1 from public.tf_tenders t where t.id = tender_id and (t.is_public or t.created_by = (select auth.uid()))));
create policy "tf add summaries" on public.tf_tender_summaries for insert
  with check (exists (select 1 from public.tf_tenders t where t.id = tender_id and (t.is_public or t.created_by = (select auth.uid()))));
create policy "tf update summaries" on public.tf_tender_summaries for update
  using (exists (select 1 from public.tf_tenders t where t.id = tender_id and (t.is_public or t.created_by = (select auth.uid()))));

-- Each business's relationship with a tender
create table if not exists public.tf_user_tenders (
  user_id uuid references auth.users(id) on delete cascade,
  tender_id uuid references public.tf_tenders(id) on delete cascade,
  status text not null default 'matched'
    check (status in ('matched','saved','applied','won','lost','dismissed')),
  match_reason text,
  eligibility jsonb,
  bid_pack jsonb,
  notes text,
  reminders_sent int[] not null default '{}',
  notified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, tender_id)
);
create index if not exists tf_user_tenders_tender_idx on public.tf_user_tenders (tender_id);
alter table public.tf_user_tenders enable row level security;
drop policy if exists "tf own tracking" on public.tf_user_tenders;
create policy "tf own tracking" on public.tf_user_tenders for all
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Tender pages the daily job follows (admins only)
create table if not exists public.tf_sources (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  url text not null,
  kind text not null default 'site',
  state text,
  district text,
  enabled boolean not null default true,
  robots_allowed boolean,
  last_status text,
  last_items int,
  last_checked_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.tf_sources enable row level security;
drop policy if exists "tf admins manage sources" on public.tf_sources;
create policy "tf admins manage sources" on public.tf_sources for all
  using (public.tf_is_admin()) with check (public.tf_is_admin());

-- What the automatic intake did (admins only)
create table if not exists public.tf_intake_log (
  id bigint generated always as identity primary key,
  kind text not null,
  detail text,
  found int not null default 0,
  added int not null default 0,
  error text,
  created_at timestamptz not null default now()
);
alter table public.tf_intake_log enable row level security;
drop policy if exists "tf admins read intake log" on public.tf_intake_log;
create policy "tf admins read intake log" on public.tf_intake_log for select using (public.tf_is_admin());

-- Matching: does a tender fit a business? Empty states / districts mean "anywhere".
create or replace function public.tf_tender_matches(p public.tf_profiles, t public.tf_tenders)
returns text language plpgsql stable set search_path = public as $$
declare k text; hit text := null;
begin
  if t.closing_at is not null and t.closing_at < now() then return null; end if;
  if t.state is not null and coalesce(array_length(p.states, 1), 0) > 0
     and not ('All India' = any(p.states))
     and not exists (select 1 from unnest(p.states) s where lower(s) = lower(t.state)) then
    return null;
  end if;
  if t.district is not null and coalesce(array_length(p.districts, 1), 0) > 0
     and not ('Any' = any(p.districts))
     and not exists (select 1 from unnest(p.districts) d where lower(d) = lower(t.district)) then
    return null;
  end if;
  if t.value is not null then
    if p.min_value is not null and t.value < p.min_value then return null; end if;
    if p.max_value is not null and t.value > p.max_value then return null; end if;
  end if;
  foreach k in array p.keywords loop
    if length(trim(k)) > 1 and (
         t.title ilike '%' || trim(k) || '%'
      or coalesce(t.work_description,'') ilike '%' || trim(k) || '%'
      or exists (select 1 from unnest(t.keywords) tk where tk ilike '%' || trim(k) || '%' or trim(k) ilike '%' || tk || '%')
    ) then
      hit := trim(k); exit;
    end if;
  end loop;
  if hit is null then return null; end if;
  return 'Matches your work: ' || hit;
end $$;

-- When a public tender is added, match it to every business
create or replace function public.tf_match_new_public_tender() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.is_public then
    insert into tf_user_tenders (user_id, tender_id, match_reason)
    select p.id, new.id, public.tf_tender_matches(p, new)
    from tf_profiles p
    where public.tf_tender_matches(p, new) is not null
    on conflict do nothing;
  end if;
  return new;
end $$;
drop trigger if exists tf_trg_match_public_tender on public.tf_tenders;
create trigger tf_trg_match_public_tender after insert on public.tf_tenders
  for each row execute function public.tf_match_new_public_tender();

-- When a business saves or edits its profile, match open public tenders
create or replace function public.tf_match_profile_to_open_tenders() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into tf_user_tenders (user_id, tender_id, match_reason)
  select new.id, t.id, public.tf_tender_matches(new, t)
  from tf_tenders t
  where t.is_public and (t.closing_at is null or t.closing_at > now())
    and public.tf_tender_matches(new, t) is not null
  on conflict do nothing;
  return new;
end $$;
drop trigger if exists tf_trg_match_profile on public.tf_profiles;
create trigger tf_trg_match_profile after insert or update of keywords, states, districts, min_value, max_value on public.tf_profiles
  for each row execute function public.tf_match_profile_to_open_tenders();

-- ---------- Daily job helpers (protected by the job secret in tf_config) ----------
create or replace function public.tf_check_job_secret(p_secret text) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if p_secret is null or not exists (select 1 from tf_config where key = 'job_secret' and value = p_secret) then
    raise exception 'not allowed';
  end if;
end $$;

-- New matches not yet announced (email)
create or replace function public.tf_job_new_matches(p_secret text)
returns table (user_id uuid, email text, business_name text, language text,
               tender_id uuid, title text, organisation text, closing_at timestamptz, value numeric)
language plpgsql security definer set search_path = public as $$
begin
  perform tf_check_job_secret(p_secret);
  return query
    select p.id, p.email, p.business_name, p.language, t.id, t.title, t.organisation, t.closing_at, t.value
    from tf_user_tenders ut join tf_profiles p on p.id = ut.user_id join tf_tenders t on t.id = ut.tender_id
    where ut.notified_at is null and ut.status = 'matched' and p.email_alerts
      and (t.closing_at is null or t.closing_at > now());
end $$;

create or replace function public.tf_job_mark_notified(p_secret text, p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform tf_check_job_secret(p_secret);
  update tf_user_tenders set notified_at = now() where user_id = p_user and notified_at is null;
end $$;

-- Deadline reminders: 7, 3 and 1 day before closing, for saved/applied tenders (email)
create or replace function public.tf_job_due_reminders(p_secret text)
returns table (user_id uuid, email text, business_name text, language text,
               tender_id uuid, title text, closing_at timestamptz, days_left int, status text)
language plpgsql security definer set search_path = public as $$
begin
  perform tf_check_job_secret(p_secret);
  return query
    select p.id, p.email, p.business_name, p.language, t.id, t.title, t.closing_at, d.days, ut.status
    from tf_user_tenders ut
    join tf_profiles p on p.id = ut.user_id
    join tf_tenders t on t.id = ut.tender_id
    cross join (values (7),(3),(1)) as d(days)
    where ut.status in ('saved','applied') and p.email_alerts
      and t.closing_at is not null and t.closing_at > now()
      and d.days = (select min(x) from (values (7),(3),(1)) v(x)
                    where t.closing_at <= now() + make_interval(days => x))
      and not (d.days = any(ut.reminders_sent));
end $$;

create or replace function public.tf_job_mark_reminded(p_secret text, p_user uuid, p_tender uuid, p_days int)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform tf_check_job_secret(p_secret);
  update tf_user_tenders set reminders_sent = array_append(reminders_sent, p_days)
  where user_id = p_user and tender_id = p_tender and not (p_days = any(reminders_sent));
end $$;

-- WhatsApp outbox: one "match" row per business (with its new tenders) + one row per due reminder
create or replace function public.tf_job_wa_outbox(p_secret text)
returns table (kind text, user_id uuid, wa_phone text, business_name text, language text, payload jsonb)
language plpgsql security definer set search_path = public as $$
begin
  perform tf_check_job_secret(p_secret);
  return query
    select 'match'::text, p.id, p.wa_phone, p.business_name, p.language,
      jsonb_build_object(
        'count', count(*),
        'tenders', jsonb_agg(jsonb_build_object('tender_id', t.id, 'title', t.title, 'closing_at', t.closing_at)
                             order by t.closing_at nulls last))
    from tf_user_tenders ut join tf_profiles p on p.id = ut.user_id join tf_tenders t on t.id = ut.tender_id
    where ut.notified_at is null and ut.status = 'matched'
      and p.wa_phone is not null and p.whatsapp_alerts
      and (t.closing_at is null or t.closing_at > now())
    group by p.id, p.wa_phone, p.business_name, p.language
  union all
    select 'reminder'::text, p.id, p.wa_phone, p.business_name, p.language,
      jsonb_build_object('tender_id', t.id, 'title', t.title, 'days_left', d.days, 'closing_at', t.closing_at)
    from tf_user_tenders ut
    join tf_profiles p on p.id = ut.user_id
    join tf_tenders t on t.id = ut.tender_id
    cross join (values (7),(3),(1)) as d(days)
    where ut.status in ('saved','applied')
      and p.wa_phone is not null and p.whatsapp_alerts
      and t.closing_at is not null and t.closing_at > now()
      and d.days = (select min(x) from (values (7),(3),(1)) v(x)
                    where t.closing_at <= now() + make_interval(days => x))
      and not (d.days = any(ut.reminders_sent));
end $$;

-- Weekly report numbers (WhatsApp first, else email)
create or replace function public.tf_job_weekly_report_v2(p_secret text)
returns table (user_id uuid, email text, wa_phone text, whatsapp_alerts boolean, business_name text, language text,
               new_matches bigint, closing_soon bigint)
language plpgsql security definer set search_path = public as $$
begin
  perform tf_check_job_secret(p_secret);
  return query
    select p.id, p.email, p.wa_phone, p.whatsapp_alerts, p.business_name, p.language,
      count(ut.tender_id) filter (where ut.created_at > now() - interval '7 days'),
      count(ut.tender_id) filter (where t.closing_at between now() and now() + interval '7 days' and ut.status <> 'dismissed')
    from tf_profiles p
    left join tf_user_tenders ut on ut.user_id = p.id
    left join tf_tenders t on t.id = ut.tender_id
    where p.email_alerts or (p.wa_phone is not null and p.whatsapp_alerts)
    group by p.id;
end $$;

-- Pages due for a check: on, not refused by robots.txt, not checked in the last 20 hours
create or replace function public.tf_job_sources_due(p_secret text, p_limit int default 6)
returns table (id uuid, name text, url text, kind text, state text, district text, robots_allowed boolean)
language plpgsql security definer set search_path = public as $$
begin
  perform tf_check_job_secret(p_secret);
  return query
    select s.id, s.name, s.url, s.kind, s.state, s.district, s.robots_allowed
    from tf_sources s
    where s.enabled and (s.last_checked_at is null or s.last_checked_at < now() - interval '20 hours')
    order by s.last_checked_at nulls first
    limit greatest(1, least(coalesce(p_limit, 6), 50));
end $$;

create or replace function public.tf_job_source_result(p_secret text, p_id uuid, p_status text, p_items int, p_robots boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform tf_check_job_secret(p_secret);
  update tf_sources set last_status = left(p_status, 300), last_items = p_items, last_checked_at = now(),
    robots_allowed = coalesce(p_robots, robots_allowed)
  where id = p_id;
end $$;

create or replace function public.tf_job_log_intake(p_secret text, p_kind text, p_detail text, p_found int, p_added int, p_error text)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform tf_check_job_secret(p_secret);
  insert into tf_intake_log (kind, detail, found, added, error)
  values (left(p_kind, 20), left(p_detail, 500), coalesce(p_found, 0), coalesce(p_added, 0), left(p_error, 500));
end $$;

-- Add a public tender found by the robot / email intake. Skips duplicates and closed tenders. Returns the new id or null.
create or replace function public.tf_job_add_public_tender(p_secret text, p jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
  v_title text := left(trim(coalesce(p->>'title', '')), 300);
  v_ref text := nullif(left(trim(coalesce(p->>'tender_ref', '')), 200), '');
  v_org text := nullif(left(trim(coalesce(p->>'organisation', '')), 200), '');
  v_closing timestamptz;
  v_published date;
  v_value numeric; v_emd numeric; v_fee numeric;
begin
  perform tf_check_job_secret(p_secret);
  if length(v_title) < 6 then return null; end if;
  begin v_closing := (p->>'closing_at')::timestamptz; exception when others then v_closing := null; end;
  begin v_published := (p->>'published_on')::date; exception when others then v_published := null; end;
  begin v_value := nullif(regexp_replace(coalesce(p->>'value',''), '[^0-9.]', '', 'g'), '')::numeric; exception when others then v_value := null; end;
  begin v_emd := nullif(regexp_replace(coalesce(p->>'emd',''), '[^0-9.]', '', 'g'), '')::numeric; exception when others then v_emd := null; end;
  begin v_fee := nullif(regexp_replace(coalesce(p->>'fee',''), '[^0-9.]', '', 'g'), '')::numeric; exception when others then v_fee := null; end;
  if v_closing is not null and v_closing < now() then return null; end if;

  if exists (
    select 1 from tf_tenders t where t.is_public and (
      (v_ref is not null and lower(t.tender_ref) = lower(v_ref))
      or (lower(t.title) = lower(v_title) and coalesce(lower(t.organisation), '') = coalesce(lower(v_org), ''))
    )
  ) then
    return null;
  end if;

  insert into tf_tenders (is_public, source, title, organisation, location, state, district, tender_ref, url,
    value, emd, fee, published_on, closing_at, work_description, eligibility, documents, keywords, raw_text)
  values (
    true,
    left(coalesce(p->>'source', 'site'), 20),
    v_title, v_org,
    nullif(left(p->>'location', 200), ''),
    nullif(left(p->>'state', 80), ''),
    nullif(left(p->>'district', 80), ''),
    v_ref,
    case when p->>'url' ~ '^https?://' then left(p->>'url', 500) else null end,
    v_value, v_emd, v_fee, v_published, v_closing,
    nullif(left(p->>'work_description', 2000), ''),
    case when jsonb_typeof(p->'eligibility') = 'array' then p->'eligibility' else '[]'::jsonb end,
    case when jsonb_typeof(p->'documents') = 'array' then p->'documents' else '[]'::jsonb end,
    case when jsonb_typeof(p->'keywords') = 'array'
      then array(select lower(left(x, 40)) from jsonb_array_elements_text(p->'keywords') x limit 12)
      else '{}'::text[] end,
    nullif(left(p->>'raw_text', 4000), '')
  ) returning id into v_id;
  return v_id;
end $$;

-- WhatsApp: switch alerts on/off for a phone number
create or replace function public.tf_job_wa_set_alerts(p_secret text, p_phone text, p_on boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform tf_check_job_secret(p_secret);
  update tf_profiles set whatsapp_alerts = p_on, updated_at = now() where wa_phone = p_phone;
end $$;

-- WhatsApp: a short snapshot of a business for the automated reply (null if the number isn't registered)
create or replace function public.tf_job_wa_lookup(p_secret text, p_phone text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare p tf_profiles; snap jsonb;
begin
  perform tf_check_job_secret(p_secret);
  select * into p from tf_profiles where wa_phone = p_phone order by updated_at desc limit 1;
  if not found then return null; end if;
  select jsonb_build_object(
    'business_name', p.business_name,
    'language', p.language,
    'new_matches', count(*) filter (where ut.status = 'matched'),
    'saved', count(*) filter (where ut.status = 'saved'),
    'applied', count(*) filter (where ut.status = 'applied'),
    'open_tenders', coalesce((
      select jsonb_agg(x order by x->>'closing_at') from (
        select jsonb_build_object('id', t.id, 'title', t.title, 'value', t.value, 'closing_at', t.closing_at, 'status', u.status) x
        from tf_user_tenders u join tf_tenders t on t.id = u.tender_id
        where u.user_id = p.id and u.status in ('matched','saved','applied')
          and (t.closing_at is null or t.closing_at > now())
        order by t.closing_at nulls last limit 8
      ) s), '[]'::jsonb)
  ) into snap
  from tf_user_tenders ut where ut.user_id = p.id;
  return snap;
end $$;

-- Lock the helpers down: only the job functions are callable (they check the secret themselves)
revoke all on function public.tf_check_job_secret(text) from public, anon, authenticated;
revoke all on function public.tf_match_new_public_tender(), public.tf_match_profile_to_open_tenders() from public, anon, authenticated;
revoke all on function public.tf_job_new_matches(text), public.tf_job_mark_notified(text, uuid),
  public.tf_job_due_reminders(text), public.tf_job_mark_reminded(text, uuid, uuid, int),
  public.tf_job_wa_outbox(text), public.tf_job_weekly_report_v2(text), public.tf_job_sources_due(text, int),
  public.tf_job_source_result(text, uuid, text, int, boolean), public.tf_job_log_intake(text, text, text, int, int, text),
  public.tf_job_add_public_tender(text, jsonb), public.tf_job_wa_set_alerts(text, text, boolean), public.tf_job_wa_lookup(text, text)
  from public;
grant execute on function public.tf_job_new_matches(text), public.tf_job_mark_notified(text, uuid),
  public.tf_job_due_reminders(text), public.tf_job_mark_reminded(text, uuid, uuid, int),
  public.tf_job_wa_outbox(text), public.tf_job_weekly_report_v2(text), public.tf_job_sources_due(text, int),
  public.tf_job_source_result(text, uuid, text, int, boolean), public.tf_job_log_intake(text, text, text, int, int, text),
  public.tf_job_add_public_tender(text, jsonb), public.tf_job_wa_set_alerts(text, text, boolean), public.tf_job_wa_lookup(text, text)
  to anon, authenticated;

-- Private file storage for uploaded tender PDFs (each user has own folder)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('tf-tender-docs', 'tf-tender-docs', false, 20971520, array['application/pdf'])
on conflict (id) do nothing;

drop policy if exists "tf own tender files read" on storage.objects;
drop policy if exists "tf own tender files write" on storage.objects;
drop policy if exists "tf own tender files delete" on storage.objects;
create policy "tf own tender files read" on storage.objects for select
  using (bucket_id = 'tf-tender-docs' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "tf own tender files write" on storage.objects for insert
  with check (bucket_id = 'tf-tender-docs' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "tf own tender files delete" on storage.objects for delete
  using (bucket_id = 'tf-tender-docs' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- Delete everything Tender Finder holds about the signed-in user (DPDP: right to erasure).
-- The shared bidprompt login itself is kept, because HotLine / FeedSurge use it too.
create or replace function public.tf_delete_my_data() returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  delete from tf_user_tenders where user_id = auth.uid();
  delete from tf_tenders where created_by = auth.uid() and not is_public;
  delete from tf_profiles where id = auth.uid();
end $$;
revoke all on function public.tf_delete_my_data() from public, anon;
grant execute on function public.tf_delete_my_data() to authenticated;
revoke all on function public.tf_is_admin() from public, anon;
grant execute on function public.tf_is_admin() to authenticated;
