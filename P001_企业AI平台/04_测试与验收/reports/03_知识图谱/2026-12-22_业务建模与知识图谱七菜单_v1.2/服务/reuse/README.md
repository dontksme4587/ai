# reuse/ 复用模块说明（阶段一 · 数据接入首段）

本目录模块复制自任务39 旧集成 core（只读原件，未改原件），按本批契约做最小适配。
旧原件路径：`C:\sjw-agent-studio\企业AI大脑-并行实施\任务39-20261219-v1\A\集成\core\`。

| 文件 | 旧原件 | 最小改动与理由 |
|---|---|---|
| `file_reader.py` | `core/file_reader.py` | 保留 detect_decode / CSV / XLSX(zipfile+XML) 思路。新增：`list_xlsx_sheets`（按 workbook.xml 顺序+名称，经 rels 定位）；`read_xlsx` 按 sheet 读网格、指定 header_row 提取表头（合并单元格向上回填、空列名回退 `_colN`）；`detect_auto_header`（前 10 行，非空数最多、同义词命中优先、并列最早）；解析失败抛 `FileReadError` 带错误码。不依赖 openpyxl。 |
| `canonical.py` | `core/canonical.py` | 保留 `normalize_cell` / `infer_type` 语义。新增 `structure_signature(header_row, columns)`（结构签名含标题行+原始列名，修复旧版 R-04：仅改列名也必须判结构变化）；`content_signature(body, columns)`（内容签名只含规范化数据行，不含表头名）；`unique_header`（重名列按列位置唯一化 `备注#6`/`备注#7`）。 |
| `rows.py` | `core/rows.py` | 保留坏行/重复/冲突分类与 diff 语义。适配：header 按列唯一化传入；类型/日期检查改按本批角色枚举；计数口径 `valid = total - bad - duplicate - conflict`（≥0）。 |
| `mapping.py` | `core/mapping.py` | 参考旧 compare 的加/删/改名/改序告警思路，按本批契约重写 `compare_structure`：结构签名含标题行+列名；改名对按位置配对；仅改列名同样阻断，不静默沿用旧映射。 |
| `mapping_rules.py` | 旧 core 无对应（新增） | 契约第 3 节自动映射规则：表头归一化、同义词表、纯 ASCII 未知列留 pending、五选一角色、mapping_status/key_fields 派生。 |

## 未复用的旧层及理由

旧 `服务/data_access.py`、`服务/服务37.py` 的对象/批次路由层**不直接复用**：
- 证据：旧层按 `object_key + 单文件单表 + 全局批次` 设计，无来源/多工作表/标题行/启停/发布概念；
  其对应旧表在真实库 55434（本批禁止连接）。
- 复用范围：仅复用其 core 的文件解析、规范化、行分类、结构告警思路（见上表）。
- 影响：仅限本隔离工作区；不影响任何旧服务，不改动旧项目原件。
