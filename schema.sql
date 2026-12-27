-- DALIL | دليل — schema + Row Level Security. Run once in Supabase SQL Editor.
create table public.shelters(
  id bigint generated always as identity primary key,
  name text not null check (char_length(name) between 2 and 100),
  area text not null default '',
  status text not null default 'pending' check (status in ('pending','approved','rejected','suspended')));
create table public.profiles(
  id uuid primary key references auth.users on delete cascade,
  full_name text not null check (char_length(full_name) between 2 and 80),
  role text not null check (role in ('admin','manager','student','provider','institution')),
  status text not null default 'pending' check (status in ('pending','approved','rejected','suspended')),
  area text not null default '', shelter_id bigint references public.shelters,
  subject text, level text, days text, created_at timestamptz not null default now());
create table public.needs(
  id bigint generated always as identity primary key, shelter_id bigint not null references public.shelters,
  subject text not null, level text not null, days text not null, mode text not null, pay text not null,
  seats int not null check (seats between 1 and 200),
  status text not null default 'open' check (status in ('open','active','fulfilled','cancelled')),
  created_at timestamptz not null default now());
create table public.applications(
  id bigint generated always as identity primary key, need_id bigint not null references public.needs on delete cascade,
  provider_id uuid not null references public.profiles on delete cascade,
  status text not null check (status in ('invited','applied','accepted','rejected','closed')),
  unique(need_id,provider_id));
create table public.progress(
  student_id uuid primary key references public.profiles on delete cascade,
  level int not null check (level between 0 and 4), pre_score int not null check (pre_score between 0 and 8),
  updated_at timestamptz not null default now());
create table public.workshops(
  id bigint generated always as identity primary key, shelter_id bigint not null references public.shelters,
  title text not null check (char_length(title) between 2 and 120), category text not null, age_group text not null,
  goal text not null check (char_length(goal)<=300), capacity int not null check (capacity between 1 and 20),
  times text[] not null check (cardinality(times) between 1 and 4), fixed_time text,
  created_at timestamptz not null default now());
create table public.registrations(
  id bigint generated always as identity primary key, workshop_id bigint not null references public.workshops on delete cascade,
  student_id uuid references public.profiles on delete cascade, guest_name text check (char_length(guest_name)<=80),
  guardian_consent boolean not null check (guardian_consent),
  unique(workshop_id,student_id), check (student_id is not null or guest_name is not null));
create table public.votes(workshop_id bigint references public.workshops on delete cascade, user_id uuid references public.profiles on delete cascade, choice int not null, primary key(workshop_id,user_id));
create table public.ratings(workshop_id bigint references public.workshops on delete cascade, user_id uuid references public.profiles on delete cascade, stars int not null check(stars between 1 and 5), primary key(workshop_id,user_id));
create table public.questions(id bigint generated always as identity primary key, workshop_id bigint not null references public.workshops on delete cascade, body text not null check (char_length(body) between 2 and 300));
create table public.programs(id bigint generated always as identity primary key, institution_id uuid not null default auth.uid() references public.profiles on delete cascade, title text not null check(char_length(title)<=120), description text not null check(char_length(description)<=400));
create table public.support_requests(id bigint generated always as identity primary key, program_id bigint not null references public.programs on delete cascade, shelter_id bigint not null references public.shelters,
  status text not null default 'pending' check (status in ('pending','approved','rejected')), unique(program_id,shelter_id));
create table public.reports(id bigint generated always as identity primary key, reporter_id uuid not null default auth.uid() references public.profiles on delete cascade, body text not null check(char_length(body) between 3 and 400), resolved boolean not null default false, created_at timestamptz not null default now());
create table public.audit_logs(id bigint generated always as identity primary key, actor uuid, action text not null, created_at timestamptz not null default now());

-- helpers (security definer avoids recursive policies)
create function public.my_role() returns text language sql stable security definer set search_path=public as
$$ select role from profiles where id=auth.uid() and status='approved' $$;
create function public.my_shelter() returns bigint language sql stable security definer set search_path=public as
$$ select p.shelter_id from profiles p join shelters s on s.id=p.shelter_id where p.id=auth.uid() and p.status='approved' and s.status='approved' $$;
create function public.my_subject() returns text language sql stable security definer set search_path=public as
$$ select subject from profiles where id=auth.uid() and status='approved' and role='provider' $$;

-- signup: role can never be admin, everyone starts pending
create function public.handle_new_user() returns trigger language plpgsql security definer set search_path=public as $$
declare m jsonb:=new.raw_user_meta_data; r text:=m->>'role'; sid bigint;
begin
  if r is null or r not in ('manager','student','provider','institution') then r:='student'; end if;
  if r='manager' then insert into shelters(name,area) values(m->>'shelter_name',coalesce(m->>'area','')) returning id into sid;
  elsif r='student' then select id into sid from shelters where id=nullif(m->>'shelter_id','')::bigint and status='approved'; end if;
  insert into profiles(id,full_name,role,area,shelter_id,subject,level,days)
  values(new.id,coalesce(m->>'full_name','مستخدم'),r,coalesce(m->>'area',''),sid,m->>'subject',m->>'level',m->>'days');
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

create function public.list_shelters() returns table(id bigint,name text) language sql stable security definer set search_path=public as
$$ select id,name from shelters where status='approved' order by name $$;

-- state changes go through checked functions only
create function public.set_user_status(target uuid,new_status text) returns void language plpgsql security definer set search_path=public as $$
declare t profiles;
begin
  select * into t from profiles where id=target;
  if t.id is null or t.role='admin' then raise exception 'not allowed'; end if;
  if not (coalesce(my_role(),'')='admin' or (coalesce(my_role(),'')='manager' and t.role='student' and coalesce(t.shelter_id=my_shelter(),false))) then raise exception 'not allowed'; end if;
  update profiles set status=new_status where id=target;
  if t.role='manager' then update shelters set status=new_status where id=t.shelter_id; end if;
  insert into audit_logs(actor,action) values(auth.uid(),new_status||': '||t.full_name);
end $$;
create function public.apply_to_need(nid bigint) returns void language plpgsql security definer set search_path=public as $$
begin
  if not exists(select 1 from needs where id=nid and status='open' and subject=my_subject()) then raise exception 'not allowed'; end if;
  insert into applications(need_id,provider_id,status) values(nid,auth.uid(),'applied')
  on conflict(need_id,provider_id) do update set status='applied' where applications.status='invited';
end $$;
create function public.invite_provider(nid bigint,pid uuid) returns void language plpgsql security definer set search_path=public as $$
begin
  if not exists(select 1 from needs n join profiles p on p.id=pid and p.role='provider' and p.status='approved' and p.subject=n.subject
    where n.id=nid and n.status='open' and n.shelter_id=my_shelter() and my_role()='manager') then raise exception 'not allowed'; end if;
  insert into applications(need_id,provider_id,status) values(nid,pid,'invited') on conflict do nothing;
end $$;
create function public.decide_application(aid bigint,accept boolean) returns void language plpgsql security definer set search_path=public as $$
declare a applications; n needs;
begin
  select * into a from applications where id=aid;
  select * into n from needs where id=a.need_id for update;
  if n.id is null or coalesce(my_role(),'')<>'manager' or n.shelter_id is distinct from my_shelter() or n.status<>'open'
     or not exists(select 1 from applications where id=aid and status='applied') then raise exception 'not allowed'; end if;
  update applications set status=case when accept then 'accepted' else 'rejected' end where id=aid;
  if accept then
    update applications set status='closed' where need_id=n.id and id<>aid;
    update needs set status='active' where id=n.id;
  end if;
  insert into audit_logs(actor,action) values(auth.uid(),'decision on application '||aid);
end $$;
create function public.close_need(nid bigint,done boolean) returns void language plpgsql security definer set search_path=public as $$
begin
  update needs set status=case when done then 'fulfilled' else 'cancelled' end
  where id=nid and shelter_id=my_shelter() and my_role()='manager' and status=any(case when done then array['active'] else array['open','active'] end);
  if not found then raise exception 'not allowed'; end if;
  insert into audit_logs(actor,action) values(auth.uid(),'closed need '||nid);
end $$;
create function public.join_workshop(wid bigint,consent boolean,guest text default null) returns void language plpgsql security definer set search_path=public as $$
declare w workshops; r text:=coalesce(my_role(),'');
begin
  select * into w from workshops where id=wid for update;
  if w.id is null or w.shelter_id is distinct from my_shelter() or r not in ('student','manager') or consent is not true then raise exception 'not allowed'; end if;
  if (select count(*) from registrations where workshop_id=wid)>=w.capacity then raise exception 'full'; end if;
  if r='student' then insert into registrations(workshop_id,student_id,guardian_consent) values(wid,auth.uid(),true);
  else insert into registrations(workshop_id,guest_name,guardian_consent) values(wid,guest,true); end if;
end $$;
create function public.fix_time(wid bigint,choice int) returns void language plpgsql security definer set search_path=public as $$
begin
  update workshops set fixed_time=times[choice+1] where id=wid and shelter_id=my_shelter() and my_role()='manager' and times[choice+1] is not null;
  if not found then raise exception 'not allowed'; end if;
end $$;
create function public.workshop_stats() returns table(workshop_id bigint,seats_taken int,votes int[],rating numeric)
language sql stable security definer set search_path=public as $$
  select w.id,(select count(*)::int from registrations r where r.workshop_id=w.id),
    array(select (select count(*)::int from votes v where v.workshop_id=w.id and v.choice=i-1) from generate_subscripts(w.times,1) i order by i),
    (select round(avg(stars),1) from ratings x where x.workshop_id=w.id)
  from workshops w where w.shelter_id=my_shelter() or my_role()='admin' $$;
create function public.decide_support(rid bigint,ok boolean) returns void language plpgsql security definer set search_path=public as $$
begin
  update support_requests s set status=case when ok then 'approved' else 'rejected' end from programs p
  where s.id=rid and p.id=s.program_id and p.institution_id=auth.uid() and my_role()='institution';
  if not found then raise exception 'not allowed'; end if;
end $$;

-- Row Level Security
do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname='public' loop
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on public.%I from anon, authenticated',t);
    execute format('grant select on public.%I to authenticated',t);
  end loop; end $$;
grant update(full_name,area,days) on public.profiles to authenticated;
grant insert on public.needs,public.workshops,public.programs,public.support_requests,public.reports,public.progress,public.votes,public.ratings,public.questions to authenticated;
grant update on public.progress,public.votes,public.ratings to authenticated;
grant update(resolved) on public.reports to authenticated;

create policy p_read on profiles for select to authenticated using (
  id=auth.uid() or my_role()='admin'
  or (my_role()='manager' and role='student' and shelter_id=my_shelter())
  or (my_role()='manager' and my_shelter() is not null and role='provider' and status='approved')
  or (my_role() is not null and role='institution' and status='approved'));
create policy p_update on profiles for update to authenticated using (id=auth.uid()) with check (id=auth.uid());
create policy s_read on shelters for select to authenticated using (status='approved' or my_role()='admin' or id=(select shelter_id from profiles where profiles.id=auth.uid()));
create policy n_read on needs for select to authenticated using (shelter_id=my_shelter() and my_role()='manager' or my_role()='admin' or subject=my_subject());
create policy n_add on needs for insert to authenticated with check (my_role()='manager' and shelter_id=my_shelter() and status='open');
create policy a_read on applications for select to authenticated using (provider_id=auth.uid() or my_role()='admin' or (my_role()='manager' and exists(select 1 from needs n where n.id=need_id and n.shelter_id=my_shelter())));
create policy g_read on progress for select to authenticated using (student_id=auth.uid() or (my_role()='manager' and exists(select 1 from profiles p where p.id=student_id and p.shelter_id=my_shelter())));
create policy g_add on progress for insert to authenticated with check (student_id=auth.uid() and my_role()='student');
create policy g_upd on progress for update to authenticated using (student_id=auth.uid() and my_role()='student') with check (student_id=auth.uid());
create policy w_read on workshops for select to authenticated using (shelter_id=my_shelter() or my_role()='admin');
create policy w_add on workshops for insert to authenticated with check (my_role()='manager' and shelter_id=my_shelter() and fixed_time is null);
create policy r_read on registrations for select to authenticated using (student_id=auth.uid() or (my_role()='manager' and exists(select 1 from workshops w where w.id=workshop_id and w.shelter_id=my_shelter())));
create policy v_read on votes for select to authenticated using (user_id=auth.uid());
create policy v_add on votes for insert to authenticated with check (user_id=auth.uid() and my_role()='student' and exists(select 1 from workshops w where w.id=workshop_id and w.fixed_time is null and choice>=0 and choice<cardinality(w.times)));
create policy v_upd on votes for update to authenticated using (user_id=auth.uid()) with check (user_id=auth.uid() and exists(select 1 from workshops w where w.id=workshop_id and w.fixed_time is null and choice>=0 and choice<cardinality(w.times)));
create policy t_read on ratings for select to authenticated using (user_id=auth.uid());
create policy t_add on ratings for insert to authenticated with check (user_id=auth.uid() and exists(select 1 from registrations r where r.workshop_id=ratings.workshop_id and r.student_id=auth.uid()));
create policy t_upd on ratings for update to authenticated using (user_id=auth.uid()) with check (user_id=auth.uid() and exists(select 1 from registrations r where r.workshop_id=ratings.workshop_id and r.student_id=auth.uid()));
create policy q_read on questions for select to authenticated using (my_role()='manager' and exists(select 1 from workshops w where w.id=workshop_id and w.shelter_id=my_shelter()));
create policy q_add on questions for insert to authenticated with check (my_role()='student' and exists(select 1 from workshops w where w.id=workshop_id and w.shelter_id=my_shelter()));
create policy pr_read on programs for select to authenticated using (my_role() is not null);
create policy pr_add on programs for insert to authenticated with check (my_role()='institution' and institution_id=auth.uid());
create policy sr_read on support_requests for select to authenticated using (my_role()='admin' or (my_role()='manager' and shelter_id=my_shelter()) or exists(select 1 from programs p where p.id=program_id and p.institution_id=auth.uid()));
create policy sr_add on support_requests for insert to authenticated with check (my_role()='manager' and shelter_id=my_shelter() and status='pending');
create policy rp_read on reports for select to authenticated using (my_role()='admin');
create policy rp_add on reports for insert to authenticated with check (reporter_id=auth.uid() and resolved=false);
create policy rp_upd on reports for update to authenticated using (my_role()='admin') with check (my_role()='admin');
create policy l_read on audit_logs for select to authenticated using (my_role()='admin');

revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated;
grant execute on function public.list_shelters() to anon;
