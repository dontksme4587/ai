# Unified Capability Center Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Complete the capability center from registration through provider instances, lifecycle, testing, routing, health, audit and reference impact.

**Architecture:** Reuse `coordination.sqlite` and existing `/api/capabilities` projection. Add a focused capability-center service module with versioned capability records, provider instances, route rules and test/audit records. Existing fetch methods, guided builder and coordination execution remain the source of truth for their behavior.

**Tech Stack:** Python standard library, SQLite, existing HTML/ES modules, existing coordination transport.

**Spec:** `01_方案与需求/prd/05_自动化与能力中心/2026-12-23_统一能力中心设计讨论_v1.0/`.

## Global Constraints

- Registration is separate from availability and invocation.
- Draft and pending-confirmation capabilities cannot be used for formal execution.
- Published versions keep historical references. New versions do not silently migrate references.
- Unknown results require verification and cannot be retried or rerouted automatically.
- No credentials, business instances or fake successful responses are stored.
- External writes remain disabled by default.

## Implementation status

- Local checks passed for registry, service-generated evidence, versioned bindings, provider and route management, local read execution and receipt history. The browser panels use assets/capability-center.js and assets/capability-center.css.
- 27 built-in records were verified across three isolated HTTP views. 13 have entry points and 14 are unimplemented fetch methods.
- The main developer service still needs to reload. Live external providers, credential rotation and sandbox I/O remain unverified. The upgrade workflow covers capability nodes. Existing schedules and strategies keep their references.
- [Verification record](../../../../04_测试与验收/reports/2026-12-28_统一能力中心登记实施记录.md)

## Review Focus

- Duplicate capability/version and provider-instance identifiers are rejected.
- Capability cannot be published before contract and test evidence are complete.
- Disabled or unhealthy instances are rejected by route resolution.
- Overlaps are flagged. The first matching rule wins. Only an explicit backup may be considered. No match returns NO_MATCH.
- Capability deletion is blocked while referenced by flows or tasks.

### Task 1: Capability-center persistence and lifecycle API

**Files:**
- Create `03_程序与页面/api/src/modules/capability_center.py`
- Modify `03_程序与页面/api/src/modules/coordination.py`
- Test `03_程序与页面/api/tests/capability_center_acceptance.py`

Implement provider, instance, capability-version, route, test-result and audit tables. Expose registration, provider/instance CRUD, test evidence, publish/disable and route resolution through /api/capability-center. Keep /api/capabilities as a projection and /api/flows/capabilities for version-pinned nodes.

### Task 2: Capability-center page

**Files:**
- Modify `03_程序与页面/web/src/pages/flows.js`
- Modify `03_程序与页面/web/src/pages/ucc.html`
- Reuse `coordination.css`

Add provider/instance, capability lifecycle, route preview, test evidence, reference impact and audit panels. Show unavailable and unverified states explicitly.

### Task 3: Integration and verification

**Files:**
- Modify `04_测试与验收/reports/2026-12-28_统一能力中心登记实施记录.md`
- Modify `03_程序与页面/.planning/STATE.md`

Run compile, API acceptance, browser checks and existing regression checks. Record real external integration as unverified unless actually performed.

## 本轮七项补充

1. 复用提供方、实例和凭据服务。按批准的 OpenAPI 文档发现外部接口，支持本地引用、参数路径、认证方式和受控只读 POST。重复发现不重复建版本，未确认不得调用。
2. 将测试进度细化到检查项。凭据轮换允许逐绑定填写临时复验参数，不写入业务值。任何复验失败均保留旧凭据。
3. 通过公共调用记录管理内置入口。按调用和尝试记录版本、路由、来源、摘要、失败与依据，支持只读追溯。
4. 共享只读能力节点，任务能手工执行，策略可以引用真实调用作为补充依据，原指标推演不变。升级批量生成修订，旧版保留，复验后人工生效。
5. 复跑现有验收、检查旧版保护和隔离浏览器。只使用本机目录或已批准的服务，不写生产源系统。


### 七项补充自检

本机检查记录见 [七项扩展验收](../../../../04_测试与验收/reports/2026-12-28_统一能力中心七项扩展.md)。外部目录、真实凭据和用户策略联调状态以该记录为准。主服务切换前不可按旧进程评价本轮代码。
