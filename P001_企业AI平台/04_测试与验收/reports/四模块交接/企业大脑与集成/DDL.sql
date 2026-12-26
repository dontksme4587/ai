-- 企业AI平台-产销演示 v1.0 · 独立演示库 DDL
-- 目标：127.0.0.1:55434 / cluster pg27-dev-20261215 / database enterprise_brain_supply_demo_v1
-- 仅创建 public.strategy_entries_ztt；不建其他表，不改旧库与旧账号。
CREATE TABLE IF NOT EXISTS public.strategy_entries_ztt (
  entity_key      text    PRIMARY KEY,
  app_scope       text    NOT NULL,
  strategy_id     text    NOT NULL,
  revision_no     integer NOT NULL CHECK (revision_no >= 1),
  title           text    NOT NULL,
  scene           text    NOT NULL,
  role            text    NOT NULL,
  subject_type    text    NOT NULL,
  subject_code    text,
  plant           text,
  vendor          text,
  supplier        text,
  priority        integer NOT NULL DEFAULT 100,
  status          text    NOT NULL CHECK (status IN ('published','disabled')),
  active          integer NOT NULL CHECK (active IN (0,1)),
  is_deleted      integer NOT NULL DEFAULT 0 CHECK (is_deleted IN (0,1)),
  valid_from      text    NOT NULL,
  valid_to        text,
  strategy        text    NOT NULL CHECK (length(trim(strategy)) > 0),
  source          text    NOT NULL,
  ref             text    NOT NULL,
  updated_by      text    NOT NULL,
  updated_at      text    NOT NULL,
  deleted_by      text,
  deleted_at      text,
  payload_json    text    NOT NULL CHECK (jsonb_typeof(payload_json::jsonb) = 'object'),
  CONSTRAINT uq_strategy_entries_strategy_rev UNIQUE (strategy_id, revision_no),
  CONSTRAINT ck_strategy_entries_entity_key CHECK (length(trim(entity_key)) > 0)
);
CREATE INDEX IF NOT EXISTS idx_strategy_entries_lookup
  ON public.strategy_entries_ztt (app_scope, scene, role, subject_type, subject_code, active, is_deleted);
COMMENT ON TABLE public.strategy_entries_ztt IS '产销演示 v1.0 独立策略条目表；仅演示，禁止写入正式业务数据';