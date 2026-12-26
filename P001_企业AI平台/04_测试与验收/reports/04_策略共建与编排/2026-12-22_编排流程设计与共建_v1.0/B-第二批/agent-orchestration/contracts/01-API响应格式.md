# API 响应格式契约 v0.1

> 所有端点统一响应包：`{ "ok": boolean, "data": any, "error": string|null, "meta": object }`
> 步骤（step）结构沿用旧 PoC，前端回放引擎可直接复用。

## 统一 step 结构

```json
{
  "id": 1,
  "nodeId": "n1",
  "agent": "cap.readonly.inventory.lookup",
  "agentName": "库存只读查询",
  "proto": "A2A | MCP | internal | human",
  "ts": "17:50:03.182",
  "realTimestamp": "2026-12-19T17:50:03.182+08:00",
  "title": "查询库存数据库",
  "phase": "dispatch | exec | aggregate | gate | end",
  "sideEffect": false,
  "gate": false,
  "from": "orch",
  "to": "cap.readonly.inventory.lookup",
  "input": {},
  "output": {},
  "eventId": "e-0007",
  "operationId": "op-xxx",
  "attempt": 1,
  "causalEventId": "e-0005",
  "sourceVersion": "flow.procurement.readonly@v1",
  "sent": { "paramsDigest": "sha256:...", "paramKeys": ["sku","qty"] },
  "received": { "digest": "sha256:...", "status": "ok" },
  "resultVisibility": "visible",
  "note": ""
}
```

## 端点响应

| 端点 | data 结构 |
|---|---|
| `GET /api/health` | `{ "status":"ok", "clock":"real", "version":"0.1" }` |
| `GET /api/capabilities` | `[CapabilityCard, ...]` |
| `POST /api/capabilities` | `CapabilityCard`（回显注册结果） |
| `POST /api/capabilities/{id}/disable` | `{ "capabilityId":"...", "visibility":"disabled" }` |
| `POST /api/flows` | `{ "flowId":"...", "version":1, "status":"draft" }` |
| `POST /api/flows/{id}/publish` | `{ "flowId":"...", "version":1, "status":"published", "publishedAt":"..." }` |
| `GET /api/flows/{id}/versions` | `[{ "version":1, "status":"...", "publishedAt":"..." }, ...]` |
| `GET /api/flows/{id}/layout` | `{ "flowId":"...", "nodes":{}, "edges":[] }` |
| `PUT /api/flows/{id}/layout` | 同上（回显） |
| `POST /api/flows/{id}/validate` | `{ "valid":true, "errors":[] }` |
| `POST /api/runs` | `{ "runId":"...", "mode":"trial|execute", "status":"running|waiting_gate|blocked|done", "steps":[step,...] }` |
| `POST /api/runs/{id}/gate/{node}` | `{ "runId":"...", "decision":"approved|rejected", "status":"running|done|blocked", "steps":[step,...] }` |
| `GET /api/runs/{id}/steps` | `{ "runId":"...", "flowVersion":"...", "steps":[step,...], "externalCallCount":0 }` |
| `POST /api/runs/{id}/replay` | `{ "runId":"new...", "originalRunId":"...", "steps":[step,...] }` |
| `GET /api/runs/{id}/evidence` | `{ "caller":[request,...], "provider":[request,...], "matched":true }` |

## 错误语义

- `ok=false` 时 `error` 必填，且给出可读原因（如"预算超限""候选摘要变更""能力已停用""流程未发布""DAG 有环"）。
- 状态区分：`waiting_gate`（等人确认）、`result_unknown`（回执丢失）、`blocked`（不可行/拒绝/预算不足）、`cancelling`、`done`。
- 终态不回退：`done`/`blocked` 后不得再产生新步骤。
