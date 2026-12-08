-- =============================================================================
-- SitePilot AI — Supabase PostgreSQL Schema (Section 9 of Round 1 Proposal)
-- Run this once in your Supabase Dashboard -> SQL Editor.
-- =============================================================================

create extension if not exists "pgcrypto";

-- -----------------------------------------------------------------------------
-- 1. clients
-- One client can have multiple projects.
-- -----------------------------------------------------------------------------
create table if not exists public.clients (
    client_id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users(id) on delete cascade,
    name text not null,
    contact text,
    business_type text,
    created_at timestamptz not null default now()
);

create index if not exists idx_clients_user_id on public.clients (user_id);

-- -----------------------------------------------------------------------------
-- 2. projects
-- Preserves the client's original request immutably and tracks project lifecycle.
-- -----------------------------------------------------------------------------
create table if not exists public.projects (
    project_id uuid primary key default gen_random_uuid(),
    client_id uuid references public.clients(client_id) on delete set null,
    user_id uuid not null references auth.users(id) on delete cascade,
    original_request text not null check (char_length(trim(original_request)) > 0),
    project_type text,
    status text not null default 'draft'
        check (status in ('draft', 'analyzed', 'clarifying', 'in_review', 'approved')),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create index if not exists idx_projects_user_id on public.projects (user_id);
create index if not exists idx_projects_client_id on public.projects (client_id);

-- Data integrity rule (Section 9.1 & 12): Original request must remain immutable.
create or replace function public.prevent_original_request_update()
returns trigger
language plpgsql
as $$
begin
    if new.original_request is distinct from old.original_request then
        raise exception 'original_request is immutable once saved';
    end if;
    new.updated_at := now();
    return new;
end;
$$;

drop trigger if exists trg_projects_immutable_request on public.projects;
create trigger trg_projects_immutable_request
before update on public.projects
for each row
execute function public.prevent_original_request_update();

-- -----------------------------------------------------------------------------
-- 3. requirements
-- Stores extracted requirement candidates and four-way classifications.
-- -----------------------------------------------------------------------------
create table if not exists public.requirements (
    requirement_id uuid primary key default gen_random_uuid(),
    project_id uuid not null references public.projects(project_id) on delete cascade,
    item text not null,
    category text not null default 'general',
    status text not null
        check (status in ('confirmed', 'missing', 'ambiguous', 'potential_conflict', 'flagged_review')),
    explanation text,
    priority text not null default 'medium'
        check (priority in ('high', 'medium', 'low')),
    created_at timestamptz not null default now()
);

create index if not exists idx_requirements_project_id on public.requirements (project_id);

-- -----------------------------------------------------------------------------
-- 4. evidence
-- Links each requirement to its exact source phrase or later client answer.
-- -----------------------------------------------------------------------------
create table if not exists public.evidence (
    evidence_id uuid primary key default gen_random_uuid(),
    requirement_id uuid not null references public.requirements(requirement_id) on delete cascade,
    source_type text not null
        check (source_type in ('original_request', 'client_answer', 'human_review')),
    source_text text not null,
    source_reference text,
    is_verified boolean not null default false,
    created_at timestamptz not null default now()
);

create index if not exists idx_evidence_requirement_id on public.evidence (requirement_id);

-- -----------------------------------------------------------------------------
-- 5. questions
-- Stores prioritised clarification questions tied to open items.
-- -----------------------------------------------------------------------------
create table if not exists public.questions (
    question_id uuid primary key default gen_random_uuid(),
    project_id uuid not null references public.projects(project_id) on delete cascade,
    related_requirement_id uuid references public.requirements(requirement_id) on delete set null,
    question_text text not null,
    priority text not null default 'medium'
        check (priority in ('high', 'medium', 'low')),
    status text not null default 'open'
        check (status in ('open', 'answered', 'dismissed')),
    created_at timestamptz not null default now()
);

create index if not exists idx_questions_project_id on public.questions (project_id);

-- -----------------------------------------------------------------------------
-- 6. answers
-- Stores client responses (a question can have multiple answer revisions).
-- -----------------------------------------------------------------------------
create table if not exists public.answers (
    answer_id uuid primary key default gen_random_uuid(),
    question_id uuid not null references public.questions(question_id) on delete cascade,
    answer_text text not null check (char_length(trim(answer_text)) > 0),
    answered_at timestamptz not null default now()
);

create index if not exists idx_answers_question_id on public.answers (question_id);

-- -----------------------------------------------------------------------------
-- 7. brief_versions
-- Stores editable human-reviewed brief revisions separately from AI analysis.
-- -----------------------------------------------------------------------------
create table if not exists public.brief_versions (
    brief_id uuid primary key default gen_random_uuid(),
    project_id uuid not null references public.projects(project_id) on delete cascade,
    version integer not null check (version > 0),
    content jsonb not null,
    approval_status text not null default 'draft'
        check (approval_status in ('draft', 'in_review', 'approved')),
    updated_at timestamptz not null default now(),
    unique (project_id, version)
);

create index if not exists idx_brief_versions_project_id on public.brief_versions (project_id);

-- =============================================================================
-- Row Level Security (RLS) — Project-Level Access Control (Section 9.1 & 12)
-- =============================================================================
alter table public.clients enable row level security;
alter table public.projects enable row level security;
alter table public.requirements enable row level security;
alter table public.evidence enable row level security;
alter table public.questions enable row level security;
alter table public.answers enable row level security;
alter table public.brief_versions enable row level security;

-- clients policies
drop policy if exists "Users manage own clients" on public.clients;
create policy "Users manage own clients"
on public.clients
for all
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

-- projects policies
drop policy if exists "Users manage own projects" on public.projects;
create policy "Users manage own projects"
on public.projects
for all
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

-- requirements policies
drop policy if exists "Users manage own project requirements" on public.requirements;
create policy "Users manage own project requirements"
on public.requirements
for all
using (
    exists (
        select 1 from public.projects p
        where p.project_id = requirements.project_id
          and p.user_id = auth.uid()
    )
)
with check (
    exists (
        select 1 from public.projects p
        where p.project_id = requirements.project_id
          and p.user_id = auth.uid()
    )
);

-- evidence policies
drop policy if exists "Users manage own requirement evidence" on public.evidence;
create policy "Users manage own requirement evidence"
on public.evidence
for all
using (
    exists (
        select 1
        from public.requirements r
        join public.projects p on p.project_id = r.project_id
        where r.requirement_id = evidence.requirement_id
          and p.user_id = auth.uid()
    )
)
with check (
    exists (
        select 1
        from public.requirements r
        join public.projects p on p.project_id = r.project_id
        where r.requirement_id = evidence.requirement_id
          and p.user_id = auth.uid()
    )
);

-- questions policies
drop policy if exists "Users manage own project questions" on public.questions;
create policy "Users manage own project questions"
on public.questions
for all
using (
    exists (
        select 1 from public.projects p
        where p.project_id = questions.project_id
          and p.user_id = auth.uid()
    )
)
with check (
    exists (
        select 1 from public.projects p
        where p.project_id = questions.project_id
          and p.user_id = auth.uid()
    )
);

-- answers policies
drop policy if exists "Users manage own question answers" on public.answers;
create policy "Users manage own question answers"
on public.answers
for all
using (
    exists (
        select 1
        from public.questions q
        join public.projects p on p.project_id = q.project_id
        where q.question_id = answers.question_id
          and p.user_id = auth.uid()
    )
)
with check (
    exists (
        select 1
        from public.questions q
        join public.projects p on p.project_id = q.project_id
        where q.question_id = answers.question_id
          and p.user_id = auth.uid()
    )
);

-- brief_versions policies
drop policy if exists "Users manage own project briefs" on public.brief_versions;
create policy "Users manage own project briefs"
on public.brief_versions
for all
using (
    exists (
        select 1 from public.projects p
        where p.project_id = brief_versions.project_id
          and p.user_id = auth.uid()
    )
)
with check (
    exists (
        select 1 from public.projects p
        where p.project_id = brief_versions.project_id
          and p.user_id = auth.uid()
    )
);
