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

- Task 1 completed with `capability_center.py`, coordination routing, lifecycle persistence and acceptance test.
- Task 2 completed with the unified capability-center panels in `flows.js` and `ucc.html`.
- Task 3 completed with compile, API acceptance, orchestration regression and browser checks. Real external provider verification remains a user-run step.

## Review Focus

- Duplicate capability/version and provider-instance identifiers are rejected.
- Capability cannot be published before contract and test evidence are complete.
- Disabled or unhealthy instances are rejected by route resolution.
- Route conflicts and no-match are explicit errors.
- Capability deletion is blocked while referenced by flows or tasks.

### Task 1: Capability-center persistence and lifecycle API

**Files:**
- Create `03_程序与页面/api/src/modules/capability_center.py`
- Modify `03_程序与页面/api/src/modules/coordination.py`
- Test `03_程序与页面/api/tests/capability_center_acceptance.py`

Implement provider, instance, capability-version, route, test-result and audit tables. Expose registration, provider/instance CRUD, test evidence, publish/disable and route resolution through the existing `/api/capabilities` service.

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
