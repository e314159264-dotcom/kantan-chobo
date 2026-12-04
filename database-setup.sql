begin;
create table if not exists public.chobo_settings (
 ledger text primary key check(ledger in ('personal','company')),
 display_name text not null,
 start_month date not null check(extract(day from start_month)=1),
 opening_balance bigint not null,
 categories jsonb not null check(jsonb_typeof(categories)='array')
);
create table if not exists public.chobo_transactions (
 id uuid primary key default gen_random_uuid(),
 ledger text not null references public.chobo_settings(ledger),
 entry_date date not null,
 category text not null default '',
 category_code text not null default '',
 description text not null check(length(description)<=300),
 income bigint not null default 0,
 expense bigint not null default 0,
 created_by uuid default auth.uid(),
 created_at timestamptz not null default now(),
 revision bigint not null default 1,
 deleted_at timestamptz,
 check ((income between 1 and 999999999999 and expense=0) or (expense between 1 and 999999999999 and income=0))
);
create table if not exists public.chobo_history (
 id bigint generated always as identity primary key,
 ledger text not null,
 transaction_id uuid not null,
 changed_by uuid,
 changed_at timestamptz not null default now(),
 old_data jsonb not null,
 new_data jsonb not null
);
alter table public.chobo_settings enable row level security;
alter table public.chobo_transactions enable row level security;
alter table public.chobo_history enable row level security;
revoke all on public.chobo_settings,public.chobo_transactions,public.chobo_history from public,anon,authenticated;
grant select on public.chobo_settings,public.chobo_transactions,public.chobo_history to authenticated;
grant insert (ledger,entry_date,category,category_code,description,income,expense,created_by) on public.chobo_transactions to authenticated;
grant update (entry_date,category,category_code,description,income,expense,deleted_at) on public.chobo_transactions to authenticated;
drop policy if exists chobo_settings_read on public.chobo_settings;
create policy chobo_settings_read on public.chobo_settings for select to authenticated using (exists(select 1 from public.ledger_members where user_id=(select auth.uid())));
drop policy if exists chobo_read on public.chobo_transactions;
create policy chobo_read on public.chobo_transactions for select to authenticated using (exists(select 1 from public.ledger_members where user_id=(select auth.uid())));
drop policy if exists chobo_add on public.chobo_transactions;
create policy chobo_add on public.chobo_transactions for insert to authenticated with check (created_by=(select auth.uid()) and exists(select 1 from public.ledger_members where user_id=(select auth.uid())));
drop policy if exists chobo_edit on public.chobo_transactions;
create policy chobo_edit on public.chobo_transactions for update to authenticated using (deleted_at is null and exists(select 1 from public.ledger_members where user_id=(select auth.uid()))) with check (exists(select 1 from public.ledger_members where user_id=(select auth.uid())));
drop policy if exists chobo_history_read on public.chobo_history;
create policy chobo_history_read on public.chobo_history for select to authenticated using (exists(select 1 from public.ledger_members where user_id=(select auth.uid())));
create or replace function public.chobo_validate() returns trigger language plpgsql set search_path='' as $$
declare cfg public.chobo_settings%rowtype;
begin
 select * into strict cfg from public.chobo_settings where ledger=new.ledger;
 if new.entry_date < cfg.start_month then raise exception 'Date before opening month'; end if;
 if not ((new.category_code='' and new.category='' and new.income>0) or exists(select 1 from jsonb_array_elements(cfg.categories) c where c->>0=new.category_code and c->>1=new.category)) then raise exception 'Invalid category'; end if;
 if tg_op='UPDATE' then new.revision=old.revision+1; end if;
 return new;
end $$;
create or replace function public.chobo_record_history() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into public.chobo_history(ledger,transaction_id,changed_by,old_data,new_data) values(old.ledger,old.id,auth.uid(),to_jsonb(old),to_jsonb(new));
 return new;
end $$;
revoke all on function public.chobo_validate(),public.chobo_record_history() from public,anon,authenticated;
drop trigger if exists chobo_validate_row on public.chobo_transactions;
create trigger chobo_validate_row before insert or update on public.chobo_transactions for each row execute function public.chobo_validate();
drop trigger if exists chobo_audit_row on public.chobo_transactions;
create trigger chobo_audit_row after update on public.chobo_transactions for each row execute function public.chobo_record_history();
commit;
