/* ============================================================================
 * v0.20 新增：数据源注册表（数据接入的唯一实现，取代 v0.19 的「上传导入」临时代码）
 *
 *   设计原则（按用户 2026-12-12 附件）：
 *     1) 数据源 = 来源端的连接配置，不是某一张表或某一个数据对象
 *     2) 数据对象通过对数据源执行「解析」发现，不要求人工逐个创建
 *     3) 不同来源中的同名对象先分别保留，不在数据接入阶段合并（到业务建模再按语义与边界融合）
 *     4) 解析 = 发现对象 + 识别字段（一个连续过程）；解析结果允许人工检查与修正
 *     5) 本版不实现多源数据整合、不建设标准数据集（字段映射 = 字段语义识别与修正，不是映射到标准数据集）
 *
 *   ⚠ 演示边界：本地文件为真实前端解析（xlsx-lite）；外围系统与 API 为**模拟适配器**（MOCK），
 *     结果中明确标注 mock=true，不伪装成真实连接或真实扫描。
 * ==========================================================================*/
(function (global) {
  'use strict';
  var DS = global.DS, XL = global.XL;
  if (!DS) { if (global.console) global.console.error('[REG] 需要先加载 data-store.js'); return; }
  function st() { return DS.state(); }
  function pad(n) { return ('0' + n).slice(-2); }
  function now() { var d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()); }
  /* 解析令牌：每次解析唯一（毫秒 + 随机），用于内容指纹缓存与「解析时间单独变化」区分 */
  function newToken() { return String(Date.now()) + '-' + Math.random().toString(36).slice(2, 7); }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function uid(prefix, list) {
    var mx = 0; (list || []).forEach(function (x) { var n = parseInt(String(x.id || '').replace(/[^0-9]/g, ''), 10); if (!isNaN(n) && n > mx) mx = n; });
    /* 持久递增：删除来源后不回收编号（避免编号复用导致新对象继承旧对象的已发布版本） */
    var s = st();
    if (s) { s.uidSeq = s.uidSeq || {}; if (s.uidSeq[prefix] > mx) mx = s.uidSeq[prefix]; }
    var next = mx + 1;
    if (s) s.uidSeq[prefix] = next;
    return prefix + ('00' + next).slice(-3);
  }
  /* ---------------- 三类数据源（当前版本只保留这三类入口） ---------------- */
  var SRC_TYPES = [
    { key: '本地文件', desc: '本机文件夹（授权访问）；支持 xls / xlsx / csv / json / md' },
    { key: '外围系统', desc: 'SAP 等业务系统；按系统适配器与业务模块发现对象' },
    { key: 'API', desc: 'REST API；按接口元数据或响应结构发现对象' }
  ];
  var SAP_MODULES = [
    { code: 'MM', name: '物料管理' }, { code: 'PP', name: '生产计划' }, { code: 'SD', name: '销售与分销' },
    { code: 'FI', name: '财务会计' }, { code: 'CO', name: '管理会计' }, { code: 'WM', name: '仓储管理（WM/EWM）' }
  ];
  var LOCAL_EXT = ['xls', 'xlsx', 'csv', 'json', 'md'];
  function F(code, name, desc, type, pk, req, semantic, semanticName, origin) {
    return { code: code, name: name, desc: desc, type: type, pk: !!pk, req: !!req, semantic: semantic, semanticName: semanticName, origin: origin };
  }
  /* ---------------- 内置演示数据源与「已解析结果」种子 ----------------
   * 说明：SAP 侧对象与本地文件侧对象是**同一批演示数据的两种来源表示**（字段名不同），
   *       用于演示「不同来源同名对象分别保留」与「字段语义识别与修正」。 */
  var SRC_SEED = [
    { id: 'SRC-LOCAL-01', name: '采购数据共享盘', type: '本地文件', system: '本地文件系统', desc: '采购部共享目录（演示数据副本）',
      config: { folder: 'v0.20/demo-data', exts: LOCAL_EXT.slice() }, enabled: true, parseState: '成功', lastParseAt: '2026-12-12 09:24',
      parseNote: '扫描到 8 个文件：7 个结构化 Excel + 1 个 Markdown 知识文档；无失败文件', mock: false },
    { id: 'SRC-SAP-01', name: 'SAP ERP 生产与采购', type: '外围系统', system: 'SAP', desc: '生产与采购主数据（演示连接）',
      config: { host: 'sap-demo.内网（演示）', client: '800', sysnr: '00', user: 'demo_user', conn: 'RFC / OData（演示）', modules: ['MM', 'PP', 'WM'] },
      enabled: true, parseState: '部分成功', lastParseAt: '2026-12-12 09:20',
      parseNote: '按适配知识发现 5 个候选对象：4 个解析成功，1 个无当前账号权限（BOM）', mock: true },
    { id: 'SRC-API-01', name: '供应商协同平台接口', type: 'API', system: 'REST API', desc: 'OEM 供应商协同（演示）',
      config: { base: 'https://api.demo.local/supplier/v1', auth: 'Bearer Token', token: '（演示 Token，已过期）', method: 'GET', headers: 'Accept: application/json' },
      enabled: true, parseState: '失败', lastParseAt: '2026-12-12 09:25',
      parseNote: '解析失败：认证失败（HTTP 401 Unauthorized），请检查 Token 后再解析', mock: true },
    { id: 'SRC-API-02', name: '物流跟踪服务接口', type: 'API', system: 'REST API', desc: '运输与到货跟踪（未配置完整）',
      config: { base: '', auth: 'API Key', method: 'GET', headers: '' }, enabled: false, parseState: '未解析', lastParseAt: '—',
      parseNote: '新增后默认停用，尚未执行解析', mock: true },
    { id: 'SRC-LOCAL-02', name: '临时共享目录（空）', type: '本地文件', system: '本地文件系统', desc: '运维临时目录，用于演示无可识别对象',
      config: { folder: '运维临时目录（已授权访问，内容为空）', exts: LOCAL_EXT.slice() }, enabled: true, parseState: '无可识别对象', lastParseAt: '2026-12-12 09:26',
      parseNote: '目录内未发现可识别的文件（支持格式：xls / xlsx / csv / json / md）', mock: false }
  ];
  var OBJ_SEED = [
    /* ---- 本地文件来源（中文表头） ---- */
    { id: 'LO-MAT', src: 'SRC-LOCAL-01', name: '物料主数据', sysType: '本地文件', sysName: '本地文件系统', location: '物料主数据.xlsx / Sheet1',
      kind: '结构化数据', parseState: '成功', raw: 'material', mock: false,
      fields: [F('物料编码', '物料编码', '物料业务唯一标识', '字符', 1, 1, '物料编码', 'material_code', 'Excel 表头 + 唯一性检查'),
        F('物料描述', '物料描述', '物料名称 / 描述', '字符', 0, 1, '物料名称', 'material_name', 'Excel 表头'),
        F('物料类型', '物料类型', '原材料 / 半成品 / 包装材料', '枚举', 0, 0, '物料类型', 'material_type', 'Excel 表头 + 取值分布'),
        F('基本单位', '基本单位', '计量单位', '枚举', 0, 0, '基本单位', 'base_uom', 'Excel 表头 + 取值分布'),
        F('物料组', '物料组', '企业物料分组', '枚举', 0, 0, '物料组', 'material_group', 'Excel 表头 + 取值分布'),
        F('采购组', '采购组', '采购责任组', '枚举', 0, 0, '采购组', 'purchase_group', 'Excel 表头 + 取值分布'),
        F('工厂', '工厂', '主责工厂', '数值', 0, 0, '工厂', 'plant', 'Excel 表头'),
        F('毛重(kg)', '毛重(kg)', '单件毛重', '数值', 0, 0, '毛重', 'gross_weight', 'Excel 表头 + 类型推断'),
        F('有效起始日期', '有效起始日期', '主数据生效日期', '日期', 0, 0, '生效日期', 'valid_from', 'Excel 表头 + 日期格式判定'),
        F('状态', '状态', '启用 / 停用', '枚举', 0, 0, '物料状态', 'status', 'Excel 表头 + 取值分布')] },
    { id: 'LO-SKU', src: 'SRC-LOCAL-01', name: 'SKU主数据', sysType: '本地文件', sysName: '本地文件系统', location: 'SKU主数据.xlsx / Sheet1',
      kind: '结构化数据', parseState: '成功', raw: 'sku', mock: false,
      fields: [F('SKU编码', 'SKU编码', 'SKU 唯一编码', '字符', 1, 1, 'SKU 编码', 'sku_code', 'Excel 表头 + 唯一性检查'),
        F('SKU描述', 'SKU描述', 'SKU 名称', '字符', 0, 1, 'SKU 名称', 'sku_name', 'Excel 表头'),
        F('产品类别', '产品类别', '产品类别', '枚举', 0, 0, '产品类别', 'product_category', 'Excel 表头 + 取值分布'),
        F('销售单位', '销售单位', '销售单位', '枚举', 0, 0, '销售单位', 'sales_uom', 'Excel 表头 + 取值分布'),
        F('品牌', '品牌', '品牌', '枚举', 0, 0, '品牌', 'brand', 'Excel 表头 + 取值分布'),
        F('规格型号', '规格型号', '规格型号', '字符', 0, 0, '规格型号', 'spec_model', 'Excel 表头'),
        F('毛重(kg)', '毛重(kg)', '毛重', '数值', 0, 0, '毛重', 'gross_weight', 'Excel 表头 + 类型推断'),
        F('工厂', '工厂', '归属工厂', '数值', 0, 0, '工厂', 'plant', 'Excel 表头'),
        F('产品组', '产品组', '产品组', '枚举', 0, 0, '产品组', 'product_group', 'Excel 表头 + 取值分布'),
        F('状态', '状态', '启用 / 停用', '枚举', 0, 0, 'SKU 状态', 'status', 'Excel 表头 + 取值分布')] },
    { id: 'LO-SUP', src: 'SRC-LOCAL-01', name: '供应商主数据', sysType: '本地文件', sysName: '本地文件系统', location: '供应商主数据.xlsx / Sheet1',
      kind: '结构化数据', parseState: '成功', raw: 'supplier', mock: false,
      fields: [F('供应商编码', '供应商编码', '供应商唯一编码', '字符', 1, 1, '供应商编码', 'supplier_code', 'Excel 表头 + 唯一性检查'),
        F('供应商名称', '供应商名称', '供应商名称', '字符', 0, 1, '供应商名称', 'supplier_name', 'Excel 表头'),
        F('国家/地区', '国家/地区', '所在国家 / 地区', '枚举', 0, 0, '国家地区', 'country', 'Excel 表头 + 取值分布'),
        F('城市', '城市', '所在城市', '枚举', 0, 0, '城市', 'city', 'Excel 表头 + 取值分布'),
        F('联系人', '联系人', '业务联系人', '字符', 0, 0, '联系人', 'contact', 'Excel 表头'),
        F('联系电话', '联系电话', '联系电话', '字符', 0, 0, '联系电话', 'phone', 'Excel 表头'),
        F('付款条件', '付款条件', '付款条件', '枚举', 0, 0, '付款条件', 'payment_term', 'Excel 表头 + 取值分布'),
        F('供应商分组', '供应商分组', '供应商分组', '枚举', 0, 0, '供应商分组', 'supplier_group', 'Excel 表头 + 取值分布'),
        F('币种', '币种', '结算币种', '枚举', 0, 0, '币种', 'currency', 'Excel 表头 + 取值分布'),
        F('状态', '状态', '合格 / 待评估 / 冻结', '枚举', 0, 0, '供应商状态', 'status', 'Excel 表头 + 取值分布')] },
    { id: 'LO-INV', src: 'SRC-LOCAL-01', name: '库存台账', sysType: '本地文件', sysName: '本地文件系统', location: '库存台账.xlsx / Sheet1',
      kind: '结构化数据', parseState: '成功', raw: 'inventory', mock: false,
      fields: [F('物料编码', '物料编码', '物料', '字符', 1, 1, '物料编码', 'material_code', 'Excel 表头'),
        F('物料描述', '物料描述', '物料描述', '字符', 0, 0, '物料名称', 'material_name', 'Excel 表头'),
        F('工厂', '工厂', '工厂', '数值', 1, 1, '工厂', 'plant', 'Excel 表头'),
        F('库存地点', '库存地点', '库存地点', '数值', 1, 1, '库存地点', 'storage_loc', 'Excel 表头'),
        F('现有库存数量', '现有库存数量', '现有库存', '数值', 0, 0, '现有库存', 'qty_on_hand', 'Excel 表头 + 类型推断'),
        F('单位', '单位', '单位', '枚举', 0, 0, '单位', 'uom', 'Excel 表头 + 取值分布'),
        F('库存单价(元)', '库存单价(元)', '单价', '数值', 0, 0, '库存单价', 'price', 'Excel 表头 + 类型推断'),
        F('库存金额(元)', '库存金额(元)', '金额', '字符', 0, 0, '库存金额', 'amount', 'Excel 表头（含空值）'),
        F('库龄天数', '库龄天数', '库龄', '数值', 0, 0, '库龄天数', 'age_days', 'Excel 表头 + 类型推断'),
        F('批次号', '批次号', '批次', '字符', 0, 0, '批次号', 'batch', 'Excel 表头'),
        F('最后移动日期', '最后移动日期', '最后移动', '日期', 0, 0, '最后移动日期', 'last_move', 'Excel 表头 + 日期格式判定')] },
    { id: 'LO-BOM', src: 'SRC-LOCAL-01', name: 'BOM', sysType: '本地文件', sysName: '本地文件系统', location: 'BOM.xlsx / Sheet1',
      kind: '结构化数据', parseState: '成功', raw: 'bom', mock: false,
      fields: [F('父项SKU编码', '父项SKU编码', '父项 SKU', '字符', 1, 1, '父项 SKU', 'parent_sku', 'Excel 表头 + 组合唯一性检查'),
        F('父项SKU描述', '父项SKU描述', '父项描述', '字符', 0, 0, '父项名称', 'parent_name', 'Excel 表头'),
        F('组件物料编码', '组件物料编码', '组件物料', '字符', 1, 1, '组件物料', 'component_code', 'Excel 表头 + 组合唯一性检查'),
        F('组件物料描述', '组件物料描述', '组件描述', '字符', 0, 0, '组件名称', 'component_name', 'Excel 表头'),
        F('组件数量', '组件数量', '单台用量', '数值', 0, 1, '组件数量', 'component_qty', 'Excel 表头 + 类型推断'),
        F('单位', '单位', '计量单位', '枚举', 0, 0, '单位', 'uom', 'Excel 表头 + 取值分布'),
        F('BOM用途', 'BOM用途', 'BOM 用途', '枚举', 0, 0, 'BOM 用途', 'bom_usage', 'Excel 表头 + 取值分布'),
        F('工厂', '工厂', '工厂', '数值', 0, 0, '工厂', 'plant', 'Excel 表头'),
        F('有效期从', '有效期从', '生效日期', '日期', 0, 0, '生效日期', 'valid_from', 'Excel 表头 + 日期格式判定')] },
    { id: 'LO-CHG', src: 'SRC-LOCAL-01', name: '物料消耗记录', sysType: '本地文件', sysName: '本地文件系统', location: '物料消耗记录.xlsx / Sheet1',
      kind: '结构化数据', parseState: '成功', raw: 'consumption', mock: false,
      fields: [F('记录编号', '记录编号', '记录唯一编号', '字符', 1, 1, '记录编号', 'record_id', 'Excel 表头 + 唯一性检查'),
        F('物料编码', '物料编码', '物料', '字符', 0, 1, '物料编码', 'material_code', 'Excel 表头'),
        F('物料描述', '物料描述', '物料描述', '字符', 0, 0, '物料名称', 'material_name', 'Excel 表头'),
        F('工厂', '工厂', '工厂', '数值', 0, 0, '工厂', 'plant', 'Excel 表头'),
        F('消耗期间', '消耗期间', '消耗期间（月）', '枚举', 0, 0, '消耗期间', 'period', 'Excel 表头 + 取值分布'),
        F('消耗数量', '消耗数量', '消耗数量', '数值', 0, 0, '消耗数量', 'qty', 'Excel 表头 + 类型推断'),
        F('单位', '单位', '单位', '枚举', 0, 0, '单位', 'uom', 'Excel 表头 + 取值分布'),
        F('需求日期', '需求日期', '需求日期', '日期', 0, 0, '需求日期', 'demand_date', 'Excel 表头 + 日期格式判定'),
        F('领用部门', '领用部门', '领用部门', '枚举', 0, 0, '领用部门', 'dept', 'Excel 表头 + 取值分布')] },
    { id: 'LO-PO', src: 'SRC-LOCAL-01', name: '采购订单及交付记录', sysType: '本地文件', sysName: '本地文件系统', location: '采购订单及交付记录.xlsx / Sheet1',
      kind: '结构化数据', parseState: '成功', raw: 'po', mock: false,
      fields: [F('采购订单号', '采购订单号', '采购订单号', '字符', 1, 1, '采购订单号', 'po_no', 'Excel 表头 + 唯一性检查'),
        F('订单行号', '订单行号', '订单行号', '数值', 1, 1, '订单行号', 'item_no', 'Excel 表头 + 组合唯一性检查'),
        F('供应商编码', '供应商编码', '供应商', '字符', 0, 1, '供应商编码', 'supplier_code', 'Excel 表头'),
        F('供应商名称', '供应商名称', '供应商名称', '字符', 0, 0, '供应商名称', 'supplier_name', 'Excel 表头'),
        F('物料编码', '物料编码', '物料', '字符', 0, 1, '物料编码', 'material_code', 'Excel 表头'),
        F('物料描述', '物料描述', '物料描述', '字符', 0, 0, '物料名称', 'material_name', 'Excel 表头'),
        F('订单数量', '订单数量', '订单数量', '数值', 0, 1, '订单数量', 'order_qty', 'Excel 表头 + 类型推断'),
        F('单位', '单位', '单位', '枚举', 0, 0, '单位', 'uom', 'Excel 表头 + 取值分布'),
        F('订单日期', '订单日期', '下单日期', '日期', 0, 0, '订单日期', 'order_date', 'Excel 表头 + 日期格式判定'),
        F('计划交期', '计划交期', '计划交期', '日期', 0, 0, '计划交期', 'plan_delivery', 'Excel 表头 + 日期格式判定'),
        F('实际到货日期', '实际到货日期', '实际到货', '日期', 0, 0, '实际到货日期', 'actual_delivery', 'Excel 表头 + 日期格式判定'),
        F('到货数量', '到货数量', '到货数量', '数值', 0, 0, '到货数量', 'received_qty', 'Excel 表头 + 类型推断'),
        F('交付状态', '交付状态', '按时 / 延迟 / 部分 / 未交付', '枚举', 0, 0, '交付状态', 'delivery_status', 'Excel 表头 + 取值分布'),
        F('单价(元)', '单价(元)', '单价', '数值', 0, 0, '单价', 'price', 'Excel 表头 + 类型推断'),
        F('货币', '货币', '币种', '枚举', 0, 0, '币种', 'currency', 'Excel 表头 + 取值分布'),
        F('要求提前期(天)', '要求提前期(天)', '要求提前期', '字符', 0, 0, '要求提前期', 'req_lead_time', 'Excel 表头（空值较多）'),
        F('实际提前期(天)', '实际提前期(天)', '实际提前期', '字符', 0, 0, '实际提前期', 'actual_lead_time', 'Excel 表头（空值较多）')] },
    { id: 'LO-DOC', src: 'SRC-LOCAL-01', name: '物料说明（知识文档）', sysType: '本地文件', sysName: '本地文件系统', location: '物料说明.md',
      kind: '知识文档', parseState: '成功', raw: null, mock: false,
      parseNote: '识别为知识文档（含标题层级与表格），不作为结构化业务数据对象参与图谱实例化',
      rows: [['一级标题', '物料主数据维护说明', '维护流程与字段口径'], ['一级标题', '字段口径', '物料组 / 采购组的取值说明'], ['表格', '字段 | 含义 | 是否必填', '物料编码 | 物料业务唯一标识 | 是']],
      fields: [F('标题层级', '标题层级', '文档结构层级', '枚举', 0, 0, '文档层级', 'heading_level', 'Markdown 标题行识别'),
        F('标题', '标题', '章节标题', '字符', 0, 0, '文档标题', 'heading', 'Markdown 标题行识别'),
        F('内容', '内容', '段落或表格内容', '字符', 0, 0, '文档内容', 'content', 'Markdown 正文 / 表格识别')] },
    /* ---- 外围系统来源（SAP 技术字段名；与本地文件同名对象分别保留） ---- */
    { id: 'SA-MAT', src: 'SRC-SAP-01', name: '物料主数据', sysType: '外围系统', sysName: 'SAP', location: 'SAP 表 MARA / MAKT / MARC',
      kind: '结构化数据', parseState: '成功', raw: 'material', mock: true,
      parseNote: '模拟适配器解析（未连接真实 SAP）；与本地文件来源的「物料主数据」同名但独立保留',
      fields: [F('MATNR', '物料编号', '物料主数据唯一编号', '字符', 1, 1, '物料编码', 'material_code', 'SAP MARA-MATNR'),
        F('MAKTX', '物料描述', '物料短文本', '字符', 0, 1, '物料名称', 'material_name', 'SAP MAKT-MAKTX'),
        F('MTART', '物料类型', '物料类型代码', '字符', 0, 0, '物料类型', 'material_type', 'SAP MARA-MTART'),
        F('MEINS', '基本计量单位', '基本单位', '字符', 0, 0, '基本单位', 'base_uom', 'SAP MARA-MEINS'),
        F('MATKL', '物料组', '物料组代码', '字符', 0, 0, '物料组', 'material_group', 'SAP MARA-MATKL'),
        F('EKGRP', '采购组', '采购组代码', '字符', 0, 0, '采购组', 'purchase_group', 'SAP MARC-EKGRP'),
        F('WERKS', '工厂', '工厂代码', '字符', 0, 0, '工厂', 'plant', 'SAP MARC-WERKS'),
        F('BRGEW', '毛重', '毛重（基本单位）', '数值', 0, 0, '毛重', 'gross_weight', 'SAP MARA-BRGEW'),
        F('ERSDA', '创建日期', '主数据创建日期', '日期', 0, 0, '创建日期', 'created_on', 'SAP MARA-ERSDA'),
        F('LVORM', '删除标识', '删除标记（演示：源数据该列为启用 / 停用）', '字符', 0, 0, '删除标识', 'deletion_flag', 'SAP MARA-LVORM')] },
    { id: 'SA-SUP', src: 'SRC-SAP-01', name: '供应商主数据', sysType: '外围系统', sysName: 'SAP', location: 'SAP 表 LFA1 / LFM1',
      kind: '结构化数据', parseState: '成功', raw: 'supplier', mock: true, parseNote: '模拟适配器解析（未连接真实 SAP）',
      fields: [F('LIFNR', '供应商编号', '供应商唯一编号', '字符', 1, 1, '供应商编码', 'supplier_code', 'SAP LFA1-LIFNR'),
        F('NAME1', '供应商名称', '名称 1', '字符', 0, 1, '供应商名称', 'supplier_name', 'SAP LFA1-NAME1'),
        F('LAND1', '国家代码', '国家 / 地区代码', '字符', 0, 0, '国家地区', 'country', 'SAP LFA1-LAND1'),
        F('ORT01', '城市', '城市', '字符', 0, 0, '城市', 'city', 'SAP LFA1-ORT01'),
        F('ANSPR', '联系人', '演示：源数据该列为联系人', '字符', 0, 0, '联系人', 'contact', 'SAP LFA1-ANSPR（演示映射）'),
        F('TELF1', '联系电话', '电话 1', '字符', 0, 0, '联系电话', 'phone', 'SAP LFA1-TELF1'),
        F('ZTERM', '付款条件', '付款条件代码', '字符', 0, 0, '付款条件', 'payment_term', 'SAP LFA1-ZTERM'),
        F('KTOKK', '供应商账户组', '演示：源数据该列为供应商分组', '字符', 0, 0, '供应商分组', 'account_group', 'SAP LFA1-KTOKK'),
        F('WAERS', '币种', '币种', '字符', 0, 0, '币种', 'currency', 'SAP LFM1-WAERS'),
        F('LOEVM', '冻结标识', '演示：源数据该列为供应商状态', '字符', 0, 0, '冻结标识', 'block_flag', 'SAP LFA1-LOEVM'),
        F('BANKL', '银行代码', '供应商开户行代码', '字符', 0, 0, '银行代码', 'bank_code', 'SAP LFA1-BANKL')] },
    { id: 'SA-PO', src: 'SRC-SAP-01', name: '采购订单', sysType: '外围系统', sysName: 'SAP', location: 'SAP 表 EKKO / EKPO / EKES',
      kind: '结构化数据', parseState: '成功', raw: 'po', mock: true, parseNote: '模拟适配器解析（未连接真实 SAP）',
      fields: [F('EBELN', '采购凭证号', '采购订单号', '字符', 1, 1, '采购订单号', 'po_no', 'SAP EKKO-EBELN'),
        F('EBELP', '采购凭证行项目', '订单行号', '数值', 1, 1, '订单行号', 'item_no', 'SAP EKPO-EBELP'),
        F('LIFNR', '供应商编号', '供应商', '字符', 0, 1, '供应商编码', 'supplier_code', 'SAP EKPO-LIFNR'),
        F('NAME1', '供应商名称', '供应商名称', '字符', 0, 0, '供应商名称', 'supplier_name', 'SAP LFA1-NAME1'),
        F('MATNR', '物料编号', '物料', '字符', 0, 1, '物料编码', 'material_code', 'SAP EKPO-MATNR'),
        F('MAKTX', '物料描述', '物料短文本', '字符', 0, 0, '物料名称', 'material_name', 'SAP MAKT-MAKTX'),
        F('MENGE', '订单数量', '订单数量', '数值', 0, 1, '订单数量', 'order_qty', 'SAP EKPO-MENGE'),
        F('MEINS', '计量单位', '单位', '字符', 0, 0, '单位', 'uom', 'SAP EKPO-MEINS'),
        F('BEDAT', '采购凭证日期', '下单日期', '日期', 0, 0, '订单日期', 'order_date', 'SAP EKKO-BEDAT'),
        F('EINDT', '交货日期', '计划交期', '日期', 0, 0, '计划交期', 'plan_delivery', 'SAP EKET-EINDT'),
        F('WEDAT', '实际到货日期', '实际到货日期', '日期', 0, 0, '实际到货日期', 'actual_delivery', 'SAP 收货凭证（演示映射）'),
        F('WEMNG', '已收货数量', '实际到货数量', '数值', 0, 0, '到货数量', 'received_qty', 'SAP EKPO-WEMNG'),
        F('ELIKZ', '交货完成标识', '演示：源数据该列为交付状态', '字符', 0, 0, '交付状态', 'delivery_flag', 'SAP EKPO-ELIKZ（演示映射）'),
        F('NETPR', '净价', '单价', '数值', 0, 0, '单价', 'price', 'SAP EKPO-NETPR'),
        F('WAERS', '币种', '币种', '字符', 0, 0, '币种', 'currency', 'SAP EKKO-WAERS'),
        F('PLIFZ', '计划交货时间', '要求提前期', '字符', 0, 0, '要求提前期', 'req_lead_time', 'SAP EKPO-PLIFZ'),
        F('AGLTZ', '实际交货时间', '实际提前期', '字符', 0, 0, '实际提前期', 'actual_lead_time', 'SAP EKPO-AGLTZ'),
        F('AEDAT', '修改日期', '订单修改日期', '日期', 0, 0, '修改日期', 'changed_date', 'SAP EKKO-AEDAT')] },
    { id: 'SA-INV', src: 'SRC-SAP-01', name: '库存', sysType: '外围系统', sysName: 'SAP', location: 'SAP 表 MARD / MARA',
      kind: '结构化数据', parseState: '成功', raw: 'inventory', mock: true, parseNote: '模拟适配器解析（未连接真实 SAP）',
      fields: [F('MATNR', '物料编号', '物料', '字符', 1, 1, '物料编码', 'material_code', 'SAP MARD-MATNR'),
        F('MAKTX', '物料描述', '物料短文本', '字符', 0, 0, '物料名称', 'material_name', 'SAP MAKT-MAKTX'),
        F('WERKS', '工厂', '工厂代码', '字符', 1, 1, '工厂', 'plant', 'SAP MARD-WERKS'),
        F('LGORT', '库存地点', '库存地点', '字符', 1, 1, '库存地点', 'storage_loc', 'SAP MARD-LGORT'),
        F('LABST', '非限制使用库存', '现有库存', '数值', 0, 0, '现有库存', 'qty_on_hand', 'SAP MARD-LABST'),
        F('MEINS', '基本计量单位', '单位', '字符', 0, 0, '单位', 'uom', 'SAP MARA-MEINS'),
        F('STPRS', '标准价格', '库存单价', '数值', 0, 0, '库存单价', 'standard_price', 'SAP MBEW-STPRS（演示映射）'),
        F('SALK3', '库存金额', '库存金额（演示：源数据该列含空值）', '字符', 0, 0, '库存金额', 'stock_value', 'SAP MBEW-SALK3（演示映射）'),
        F('LAGE', '库龄天数', '库龄（演示映射）', '数值', 0, 0, '库龄天数', 'age_days', 'SAP 自定义字段（演示映射）'),
        F('CHARG', '批次', '批次号', '字符', 0, 0, '批次号', 'batch', 'SAP MCH1-CHARG'),
        F('LAEDA', '最后移动日期', '最后移动日期', '日期', 0, 0, '最后移动日期', 'last_move', 'SAP MARD-LAEDA')] },
    { id: 'SA-BOM', src: 'SRC-SAP-01', name: 'BOM 结构', sysType: '外围系统', sysName: 'SAP', location: 'SAP 表 MAST / STKO / STPO',
      kind: '结构化数据', parseState: '无法访问', raw: null, mock: true, fields: [],
      parseNote: '解析未完成：当前演示账号对 STKO / STPO 无访问权限，已按规则标记为「无法访问」，未生成字段' }
  ];
  var SEM_PAD_DONE = false;
  function ensureSeed() {
    var S = st();
    if (!S.srcs) S.srcs = clone(SRC_SEED);
    if (!S.srcObjs) S.srcObjs = clone(OBJ_SEED);
    if (!S.fieldEdit) S.fieldEdit = {};
    (S.srcObjs || []).forEach(function (o) { if (!o.lastParseAt) { var sr = (S.srcs || []).filter(function (x) { return x.id === o.src; })[0]; o.lastParseAt = sr ? sr.lastParseAt : '2026-12-12 09:24'; } });
    if (!S.objSrc) {
      S.objSrc = {};
      OBJ_MAP.forEach(function (b) {
        S.objSrc[b.obj] = b.srcObj
          ? { srcObj: b.srcObj, refs: [], declared: true, declaredBy: '演示基线声明', declaredAt: '2026-12-12 09:50',
              note: '来源不同的相同数据对象原样保留；本业务对象的来源为显式声明的单一源数据对象' }
          : { srcObj: '', refs: [], declared: true, declaredBy: '演示基线声明', declaredAt: '2026-12-12 09:50',
              note: '该业务对象由源数据对象按业务规则合成（合成规则随对象类型声明）' };
      });
    }
    if (!S.parseLog) S.parseLog = [{ id: 'PL-001', src: 'SRC-LOCAL-01', at: '2026-12-12 09:24', status: '成功', objects: 8, fields: 0, note: '内置演示结果（首次解析）' },
      { id: 'PL-002', src: 'SRC-SAP-01', at: '2026-12-12 09:20', status: '部分成功', objects: 5, fields: 0, note: '1 个对象无权限' },
      { id: 'PL-003', src: 'SRC-API-01', at: '2026-12-12 09:25', status: '失败', objects: 0, fields: 0, note: 'HTTP 401 Unauthorized' },
      { id: 'PL-004', src: 'SRC-LOCAL-02', at: '2026-12-12 09:26', status: '无可识别对象', objects: 0, fields: 0, note: '目录内未发现可识别文件' }];
    /* v0.25 就地重构：SAP 模拟对象带 2 个「知识库未覆盖」的真实字段（AEDAT 待确认 / BANKL 识别失败）。
       ① 种子字段演进：旧浏览器里已持久化的对象缺新种子字段时按序补齐（只增不改，不覆盖人工修改）；
       ② 同步补齐共享行数据的列值（本地对象按自身字段数取值，多出的列会被忽略，不影响其对齐）；
          补列按「行长度 < 字段数」判断，可重入（刷新 / 二次进入不会重复加列） */
    var LT = global.LOCALDATA && global.LOCALDATA.tables;
    if (LT && !SEM_PAD_DONE) {
      var BANKS = ['ICBC', 'CBC', 'BOC', 'CCB', 'SPDB', 'CMBC'];
      var byId = {};
      (S.srcObjs || []).forEach(function (o) { byId[o.id] = o; });
      OBJ_SEED.forEach(function (seed) {
        var o = byId[seed.id];
        if (o && o.fields && seed.fields && o.fields.length < seed.fields.length) {
          seed.fields.slice(o.fields.length).forEach(function (f) { o.fields.push(clone(f)); });
        }
      });
      var saPO = byId['SA-PO'], saSUP = byId['SA-SUP'], loPO = byId['LO-PO'];
      var poT = LT['po'], supT = LT['supplier'];
      if (saPO && saPO.fields && poT && poT.rows && poT.rows[0] && poT.rows[0].length < saPO.fields.length) {
        var di = -1;
        ((loPO && loPO.fields) || []).forEach(function (f, i) { if (di < 0 && f.type === '日期') di = i; });
        poT.rows.forEach(function (r) { r.push(di >= 0 && r[di] !== undefined ? String(r[di]) : ''); });
      }
      if (saSUP && saSUP.fields && supT && supT.rows && supT.rows[0] && supT.rows[0].length < saSUP.fields.length) {
        supT.rows.forEach(function (r, i) { r.push(BANKS[i % BANKS.length]); });
      }
      SEM_PAD_DONE = true;
    }
    return S;
  }
  /* ---------------- 行数据（内置对象取自统一演示数据；上传/本机文件为解析结果） ---------------- */
  function effRows(o) {
    var raw = rowsOf(o);
    var sem = global.DS && global.DS.sem;
    if (sem && sem.effectiveRows) return sem.effectiveRows(o.id, raw);
    return raw;
  }
  function rawRowsOf(o) {
    if (o.rows) return o.rows;
    if (!o.raw) return [];
    var t = global.LOCALDATA && global.LOCALDATA.tables ? global.LOCALDATA.tables[o.raw] : null;
    return t ? t.rows : [];
  }
  /* 来源字段映射：目标字段 ← 源列名（按列名解析，不用列位置硬套）。默认即自身列。 */
  function fieldSrc(objId) { var s = st(); return (s.fieldSrc && s.fieldSrc[objId]) || {}; }
  function fieldSrcMeta(objId) { var s = st(); return (s.fieldSrcMeta && s.fieldSrcMeta[objId]) || {}; }
  function srcColumns(objId) { return autoFields(objId).map(function (f, i) { return { name: f.name || f.code, index: i, type: f.type }; }); }
  function resolveFieldSrc(objId) {
    /* 映射必须能在「当前文件 / Sheet / 结构版本」内唯一定位：
     * - 保存时该列名唯一 → 仍按名解析（允许正常调序）；名字消失 → 失效，名字变重名 → 歧义；
     * - 保存时该列名重名 → 必须由「保存时的候选列集合 + 列号」共同证明：
     *   候选集合必须完全一致（插列 / 删同名列都会移位，集合随之变化）且该位置名字一致；
     *   任一条不成立 → 失效待复核，禁止静默改取另一列；
     * - 旧映射缺保存依据（无候选集合）→ 仅当列名唯一才可按名解析，重名一律保守失效。
     * 任一不能证明 → stale / ambiguous，由可用性检查阻断发布。 */
    var fs = fieldSrc(objId), byName = {}, cols = autoFields(objId);
    cols.forEach(function (f, i) {
      var nm = f.name || f.code; if (nm === undefined || nm === null) return;
      (byName[nm] = byName[nm] || []).push(i);
    });
    var out = {}, stale = [], ambiguous = [];
    Object.keys(fs).forEach(function (code) {
      var v = fs[code];
      var nm = (v && typeof v === 'object') ? v.name : v;
      var ix = (v && typeof v === 'object' && v.index !== undefined && v.index !== null) ? Number(v.index) : null;
      var hasCands = !!(v && typeof v === 'object' && Array.isArray(v.cands));
      var saved = hasCands ? v.cands.map(Number) : null;
      var at = (ix === null) ? '' : ('（列 ' + (ix + 1) + '）');
      if (nm === undefined || nm === null || nm === '') { stale.push({ code: code, col: String(nm), why: '未指定源列' }); return; }
      var cand = byName[nm];
      if (!cand || !cand.length) { stale.push({ code: code, col: String(nm) + at, why: '源列已不存在' }); return; }
      if (!hasCands) {
        /* 旧映射缺证明：只有列名唯一才能无歧义地按名解析 */
        if (cand.length === 1) { out[code] = cand[0]; return; }
        stale.push({ code: code, col: String(nm) + at, why: '缺少保存时的候选依据，无法证明所选列，请重新指定（候选列 ' + cand.map(function (i) { return i + 1; }).join('/') + '）' });
        return;
      }
      if (saved.length <= 1) {
        /* 保存时该列名唯一 → 允许正常调序；现重名 → 无法唯一定位 */
        if (cand.length === 1) { out[code] = cand[0]; return; }
        ambiguous.push({ code: code, col: String(nm), candidates: cand.slice() });
        return;
      }
      /* 保存时重名：候选集合必须保持完全一致，且选中列仍在原位同名，才能证明是原列 */
      var sameSet = cand.length === saved.length && saved.every(function (i) { return cand.indexOf(i) >= 0; });
      if (!sameSet) {
        stale.push({ code: code, col: String(nm) + at, why: '保存时该列名重名，结构或候选列集合已变化（插列 / 删同名列会移位），无法证明仍是原列，请重新指定' });
        return;
      }
      var c = cols[ix];
      var ixOk = !!(ix !== null && c && String(c.name || c.code) === String(nm));
      if (ixOk) { out[code] = ix; return; }
      ambiguous.push({ code: code, col: String(nm), candidates: cand.slice() });
    });
    return { map: out, stale: stale, ambiguous: ambiguous };
  }
  /* 当前结构签名（列序 + 列名）：用于判断「仅按名」的映射是否仍在同一结构内 */
  function structSig(objId) { return autoFields(objId).map(function (f, i) { return i + ':' + (f.name || f.code); }).join('|'); }
  function candIndexes(objId, nm) { var out = []; autoFields(objId).forEach(function (f, i) { if (String(f.name || f.code) === String(nm)) out.push(i); }); return out; }
  /* 行内容签名（仅值变化判定用；比较原始行，不受来源字段映射投影影响） */
  function rowsSig(rows) { return (rows || []).map(function (r) { return (r || []).join('\u0001'); }).join('\u0002'); }
  function layoutSig(fields) { return (fields || []).map(function (f, i) { return i + ':' + f.code + ':' + (f.type || ''); }).join('|'); }
  function saveFieldSrc(objId, patch, meta) {
    var o = object(objId); if (!o) return { err: '对象不存在' };
    if (!validObjId(objId)) return { err: '非法对象标识' };
    var s = st();
    s.fieldSrc = s.fieldSrc || {}; s.fieldSrcMeta = s.fieldSrcMeta || {};
    var cur = s.fieldSrc[objId] || {}, cm = s.fieldSrcMeta[objId] || {}, before = [];
    Object.keys(patch || {}).forEach(function (code) {
      var prev = cur[code];
      before.push(code + '：' + (prev === undefined ? '（默认自身列）' : (typeof prev === 'object' ? (prev.name + '（列 ' + (Number(prev.index) + 1) + '）') : prev)));
      var pv = patch[code];
      if (pv === null || pv === '') { delete cur[code]; }
      else {
        var nmv = (pv && typeof pv === 'object') ? String(pv.name) : String(pv);
        var ixv = (pv && typeof pv === 'object' && pv.index !== undefined && pv.index !== null) ? Number(pv.index) : null;
        /* 保存确认时的依据：文件 / Sheet 结构签名 + 当时的重名候选集合（无列号时用于保守判定） */
        cur[code] = { name: nmv, index: ixv, structSig: structSig(objId), cands: candIndexes(objId, nmv), by: (meta && meta.by) || '当前用户', at: now(), status: (meta && meta.status) || '已确认', basis: (meta && meta.basis) || '人工指定源列' };
      }
      cm[code] = Object.assign({}, cm[code] || {}, meta || {}, { at: now() });
    });
    s.fieldSrc[objId] = cur; s.fieldSrcMeta[objId] = cm;
    DS.persist();
    DS.audit('维护来源字段映射', '源数据对象 ' + objId + ' ' + o.name, before.join('；'),
      Object.keys(patch || {}).map(function (c) { var pv = patch[c]; return c + ' ← ' + (pv && typeof pv === 'object' ? (pv.name + '（列 ' + (Number(pv.index) + 1) + '）') : pv); }).join('；') + (meta && meta.status ? ('（' + meta.status + '）') : ''));
    return { ok: true, map: cur };
  }
  /* 行值投影：按映射解析出的源列取值，保证预览 / 边界 / 检查 / 发布 / 下游取数同源 */
  function rowsOf(o) {
    var raw = rawRowsOf(o), fs = (st().fieldSrc || {})[o.id];
    if (!fs) return raw;
    var res = resolveFieldSrc(o.id);
    var list = fields(o.id), idx = [], identity = true;
    list.forEach(function (f, i) {
      /* 只采用可唯一定位的映射；歧义 / 失效映射保持自身列，由检查阻断发布，不猜测 */
      var j = (res.map[f.code] === undefined) ? i : res.map[f.code];
      if (j !== i) identity = false;
      idx.push(j);
    });
    if (identity) return raw;
    return raw.map(function (r) { return idx.map(function (j) { return r[j]; }); });
  }
  function validObjId(id) { return typeof id === 'string' && id.trim() !== '' && !/^(undefined|null)$/i.test(id.trim()); }
  /* v0.30：补齐权限（演示操作）——无法访问对象经用户显式确认后才转为可解析，
   * 字段与记录由 MOCK 适配器按演示表生成并如实标注；重解析本身不再偷偷"补权限"。 */
  function grantAccess(objId) {
    var o = object(objId); if (!o) return { err: '对象不存在' };
    if (o.parseState !== '无法访问') return { err: '该对象当前无需补权限' };
    var tpl = OBJ_SEED.filter(function (x) { return x.raw === 'bom' && x.fields && x.fields.length; })[0];
    o.parseState = '成功';
    o.parseNote = '权限已补齐（用户确认的演示操作）；字段与记录由 MOCK 适配器按演示 BOM 表生成，非真实 SAP 查询';
    if (tpl) { o.autoFields = clone(tpl.fields); o.fields = clone(tpl.fields); o.raw = tpl.raw; }
    o.mock = true;
    DS.persist();
    DS.audit('补齐权限', o.id + ' ' + o.name, '无法访问', '成功（MOCK 演示补齐）');
    return { ok: objId };
  }
  /* ---------------- 对外：数据源维护 ---------------- */
  function sources() { return ensureSeed().srcs; }
  function source(id) { return sources().filter(function (x) { return x.id === id; })[0] || null; }
  function draft(type) {
    if (type === '本地文件') return { type: type, name: '', desc: '', config: { folder: '（未选择）', exts: LOCAL_EXT.slice() } };
    if (type === '外围系统') return { type: type, name: '', desc: '', system: 'SAP', config: { host: '', client: '', sysnr: '', user: '', password: '', conn: 'RFC / OData', modules: [] } };
    return { type: type, name: '', desc: '', system: 'REST API', config: { base: '', auth: 'API Key', method: 'GET', headers: '' } };
  }
  function validate(cfg) {
    var e = [];
    if (!cfg || !cfg.type) return ['未选择数据源类型'];
    if (!String(cfg.name || '').trim()) e.push('数据源名称必填');
    if (cfg.type === '本地文件') {
      if (!cfg.config.folder || cfg.config.folder === '（未选择）') e.push('请选择本机文件夹（需浏览器授权访问）');
    } else if (cfg.type === '外围系统') {
      if (!cfg.system) e.push('请选择系统类型');
      if (!String(cfg.config.host || '').trim()) e.push('系统地址 / 主机地址必填');
      if (cfg.system === 'SAP') {
        if (!String(cfg.config.client || '').trim()) e.push('SAP 客户端 / Client 必填');
        if (!cfg.config.modules || !cfg.config.modules.length) e.push('SAP 需至少选择一个业务模块（限定对象发现范围）');
      }
      if (!String(cfg.config.conn || '').trim()) e.push('连接方式 / 接口适配方式必填');
    } else {
      if (!String(cfg.config.base || '').trim()) e.push('API 基础地址必填');
      if (!cfg.config.auth) e.push('请选择认证方式');
      if (cfg.config.auth === 'API Key' && !String(cfg.config.key || '').trim()) e.push('API Key 必填');
      if (cfg.config.auth === 'Bearer Token' && !String(cfg.config.token || '').trim()) e.push('Bearer Token 必填');
      if (cfg.config.auth === 'Basic Auth' && (!String(cfg.config.user || '').trim() || !cfg.config.pass)) e.push('Basic Auth 需填写用户名与密码');
    }
    return e;
  }
  function add(cfg) {
    var S = ensureSeed(), errs = validate(cfg);
    if (errs.length) return { err: errs.join('；') };
    var id = uid('SRC-N-', S.srcs);
    var rec = { id: id, name: cfg.name, type: cfg.type, system: cfg.system || (cfg.type === '本地文件' ? '本地文件系统' : 'REST API'),
      desc: cfg.desc || '', config: clone(cfg.config), files: clone(cfg.files || []), enabled: false, parseState: '未解析', lastParseAt: '—',
      parseNote: '新增后默认停用；启用并执行「解析源数据对象」后才会发现对象', mock: cfg.type !== '本地文件' };
    S.srcs.push(rec); DS.persist();
    DS.audit('新增数据源', id + ' ' + cfg.name, '—', cfg.type + '（默认停用，未解析）');
    return { ok: id, rec: rec };
  }
  function update(id, cfg) {
    var S = ensureSeed(), s = source(id); if (!s) return { err: '数据源不存在' };
    var errs = validate({ type: cfg.type || s.type, name: cfg.name, system: cfg.system, config: cfg.config }); 
    if (errs.length) return { err: errs.join('；') };
    var before = s.name + ' / ' + s.config.folder || s.config.host || s.config.base;
    s.name = cfg.name; s.desc = cfg.desc; if (cfg.system) s.system = cfg.system;
    s.config = clone(cfg.config);
    if (cfg.files && cfg.files.length) s.files = clone(cfg.files);
    DS.persist();
    var objs = objects().filter(function (o) { return o.src === id; }).length;
    DS.audit('修改数据源', id + ' ' + cfg.name, before, '连接配置已更新（关联对象 ' + objs + ' 个，原有解析结果保留）');
    return { ok: true, needReparse: objs > 0, objects: objs };
  }
  function businessRefsOfSource(id) {
    var out = [];
    objects().filter(function (o) { return o.src === id; }).forEach(function (o) {
      businessRefsOfDataObject(o.id).forEach(function (x) { out.push(o.id + ' → ' + x); });
    });
    return out;
  }
  function remove(id) {
    var S = ensureSeed(), s = source(id); if (!s) return { err: '数据源不存在' };
    var bro = businessRefsOfSource(id);
    if (bro.length) return { err: '数据源下的数据对象已被业务对象引用，不能直接删除', impacts: bro, blocked: true };
    var objs = objects().filter(function (o) { return o.src === id; });
    var logs = (S.parseLog || []).filter(function (l) { return l.src === id; });
    return { err: '删除数据源需要确认', impacts: ['数据源：' + s.name + '（' + s.type + '）'].concat(objs.map(function (o) { return '数据对象：' + o.name + '（' + o.location + '）'; })).concat(logs.map(function (l) { return '接入批次 ' + l.id + '（' + l.at + ' ' + l.status + '）'; })), needConfirm: true };
  }
  function removeForce(id) {
    var S = ensureSeed(), s = source(id); if (!s) return { err: '数据源不存在' };
    var bro = businessRefsOfSource(id);
    if (bro.length) return { err: '数据源下的数据对象已被业务对象引用，请先解除业务对象来源', impacts: bro, blocked: true };
    var n = objects().filter(function (o) { return o.src === id; }).length;
    var doomed = objects().filter(function (o) { return o.src === id; }).map(function (o) { return o.id; });
    S.srcs = S.srcs.filter(function (x) { return x.id !== id; });
    S.srcObjs = S.srcObjs.filter(function (o) { return o.src !== id; });
    S.parseLog = (S.parseLog || []).filter(function (l) { return l.src !== id; });
    doomed.forEach(function (oid) {
      if (st().pub) delete st().pub[oid];
      Object.keys(S.fieldEdit || {}).forEach(function (k) { if (k.indexOf(oid + '|') === 0) delete S.fieldEdit[k]; });
      if (st().fieldSrc) delete st().fieldSrc[oid];
      if (st().fieldSrcMeta) delete st().fieldSrcMeta[oid];
      Object.keys(S.objSrc || {}).forEach(function (k) {
        var d = S.objSrc[k] || {};
        if (d.srcObj === oid) { delete S.objSrc[k]; return; }
        if ((d.refs || []).indexOf(oid) >= 0) d.refs = (d.refs || []).filter(function (x) { return x !== oid; });
      });
    });
    DS.persist();
    DS.audit('删除数据源（已确认影响）', id + ' ' + s.name, '关联对象 ' + n + ' 个', '数据源、解析对象与接入批次一并移除（已确认）');
    return { ok: true, removedObjects: n };
  }
  function removeBatch(id) {
    var S = ensureSeed(), l = (S.parseLog || []).filter(function (x) { return x.id === id; })[0];
    if (!l) return { err: '接入批次不存在' };
    var objs = objects().filter(function (o) { return (l.objectIds || []).indexOf(o.id) >= 0; });
    return { err: '删除接入批次需要确认', impacts: ['批次：' + l.id + ' · ' + l.at + ' · ' + l.status].concat(objs.map(function (o) { return '关联数据对象：' + o.id + ' ' + o.name; })), needConfirm: true };
  }
  function removeBatchForce(id) {
    var S = ensureSeed(), l = (S.parseLog || []).filter(function (x) { return x.id === id; })[0];
    if (!l) return { err: '接入批次不存在' };
    S.parseLog = (S.parseLog || []).filter(function (x) { return x.id !== id; });
    DS.persist(); DS.audit('删除接入批次', id, l.status, '删除批次记录；数据对象保留，需单独维护');
    return { ok: true, id: id };
  }
  function copySource(id) {
    var S = ensureSeed(), s = source(id); if (!s) return { err: '数据源不存在' };
    var n = 1, nid = id + '-C' + ('00' + n).slice(-2);
    while (S.srcs.some(function (x) { return x.id === nid; })) { n++; nid = id + '-C' + ('00' + n).slice(-2); }
    var c = clone(s); c.id = nid; c.name = s.name + ' 副本'; c.enabled = false; c.status = '未启用'; c.batches = 0;
    S.srcs.push(c); DS.persist();
    DS.audit('复制数据源', id + ' → ' + nid, s.name, c.name + '（停用态副本，未复制解析对象）');
    return { ok: true, id: nid, name: c.name };
  }
  function businessRefsOfDataObject(id) {
    var b = (st() && st().biz) || {}, out = [];
    Object.keys(b.objDefs || {}).forEach(function (code) {
      var d = b.objDefs[code];
      if (d && (d.src === id || (b.obj && b.obj[code] && b.obj[code].src === id))) out.push(code + ' ' + (d.name || ''));
    });
    return out;
  }
  function removeObject(id) {
    var S = ensureSeed(), o = object(id); if (!o) return { err: '数据对象不存在' };
    var brefs = businessRefsOfDataObject(id);
    if (brefs.length) return { err: '数据对象已被业务对象引用，不能直接删除', impacts: brefs.map(function (x) { return '业务对象：' + x; }), blocked: true };
    var pub = st().pub || {};
    var vers = (pub[id] && pub[id].list) || [];
    return { err: '删除数据对象需要确认', impacts: ['数据对象：' + o.name + '（' + id + '）'].concat(vers.map(function (v) { return '数据版本：' + v.id + ' · ' + v.count + ' 条'; })), needConfirm: true };
  }
  function removeObjectForce(id) {
    var S = ensureSeed(), o = object(id); if (!o) return { err: '数据对象不存在' };
    var brefs = businessRefsOfDataObject(id);
    if (brefs.length) return { err: '数据对象已被业务对象引用，请先解除来源关联', impacts: brefs, blocked: true };
    if (!S.srcObjs) S.srcObjs = [];
    S.srcObjs = S.srcObjs.filter(function (x) { return x.id !== id; });
    Object.keys(S.fieldEdit || {}).forEach(function (k) { if (k.indexOf(id + '|') === 0) delete S.fieldEdit[k]; });
    Object.keys(S.objSrc || {}).forEach(function (k) {
      var d = S.objSrc[k] || {};
      if (d.srcObj === id) { delete S.objSrc[k]; return; }
      if ((d.refs || []).indexOf(id) >= 0) d.refs = (d.refs || []).filter(function (x) { return x !== id; });
    });
    if (st().pub) delete st().pub[id];
    if (st().fieldSrc) delete st().fieldSrc[id];
    if (st().fieldSrcMeta) delete st().fieldSrcMeta[id];
    DS.persist();
    DS.audit('删除数据对象', id + ' ' + o.name, '已存在', '移除解析对象与发布版本；数据源保留');
    return { ok: true, name: o.name };
  }
  function setObjectEnabled(id, enabled) {
    var o = object(id); if (!o) return { err: '数据对象不存在' };
    o.enabled = !!enabled; DS.persist();
    DS.audit(enabled ? '启用数据对象' : '停用数据对象', id + ' ' + o.name, enabled ? '停用' : '启用', enabled ? '启用' : '停用（不再参与下游取数）');
    return { ok: true, enabled: !!enabled };
  }
  function copyObject(id) {
    var S = ensureSeed(), o = object(id); if (!o) return { err: '数据对象不存在' };
    var n = 1, nid = id + '-C' + ('00' + n).slice(-2);
    while (S.srcObjs.some(function (x) { return x.id === nid; })) { n++; nid = id + '-C' + ('00' + n).slice(-2); }
    var c = clone(o); c.id = nid; c.name = o.name + ' 副本'; c.enabled = true; c.lastParseAt = new Date().toISOString().slice(0, 16).replace('T', ' ');
    S.srcObjs.push(c); DS.persist();
    DS.audit('复制数据对象', id + ' → ' + nid, o.name, c.name + '（复制字段与解析结果，来源不变）');
    return { ok: true, id: nid, name: c.name };
  }
  function renameObject(id, name) {
    var o = object(id); if (!o) return { err: '数据对象不存在' };
    name = String(name || '').trim(); if (!name) return { err: '数据对象名称不能为空' };
    var before = o.name; o.name = name; DS.persist();
    DS.audit('重命名数据对象', id, before, name);
    return { ok: true, name: name };
  }
  function toggle(id, on) {
    var s = source(id); if (!s) return { err: '数据源不存在' };
    var b = s.enabled; s.enabled = !!on;
    if (!on) s.parseNote = (s.parseNote || '') + '｜已停用：停用后不允许执行新的解析或数据接入任务，已有解析结果与历史记录保留';
    DS.persist();
    DS.audit(on ? '启用数据源' : '停用数据源', id + ' ' + s.name, b ? '启用' : '停用', on ? '启用' : '停用');
    return { ok: true };
  }
  function testConn(id) {
    var s = source(id); if (!s) return { err: '数据源不存在' };
    var ok = true, detail = '连接正常';
    if (s.type === '本地文件') { ok = s.config.folder !== '（未选择）'; detail = ok ? '文件夹可访问（授权有效）' : '文件夹未选择或无访问授权'; }
    else if (s.type === '外围系统') { ok = !!String(s.config.host || '').trim(); detail = ok ? '与 ' + s.system + ' 演示适配器握手成功（模拟）' : '系统地址为空'; }
    else { ok = false; detail = '认证失败：HTTP 401 Unauthorized（演示适配器返回）'; }
    s.connState = ok ? '正常' : '异常'; s.connTestAt = now(); s.connDetail = detail;
    DS.persist();
    DS.audit('测试连接', s.id + ' ' + s.name, '—', detail + '（模拟）');
    return { ok: ok, detail: detail, at: s.connTestAt };
  }
  /* ---------------- 对外：解析源数据对象 ---------------- */
  function preCheck(id) {
    var s = source(id); if (!s) return { ok: false, reason: '数据源不存在' };
    if (!s.enabled) return { ok: false, reason: '数据源处于停用状态，不允许执行新的解析' };
    var errs = validate({ type: s.type, name: s.name, system: s.system, config: s.config });
    if (errs.length) return { ok: false, reason: '连接配置不完整：' + errs.join('；') };
    if (s.type === '本地文件' && s.config.folder === '（未选择）') return { ok: false, reason: '未选择本机文件夹（或浏览器未授予访问授权），请重新选择文件夹' };
    return { ok: true };
  }
  function reparseNote(id) {
    var s = source(id), existing = objects().filter(function (o) { return o.src === id; });
    return { objects: existing.length, at: s.lastParseAt, note: existing.length ? '将按「数据源 + 对象标识」更新已有对象，不重复创建；人工修正结果会保留并提示字段变化。' : '本次为该数据源的首次解析。' };
  }
  function parse(ids, taskId) {
    var S = ensureSeed(), out = [];
    (ids || []).forEach(function (id) {
      var s = source(id); if (!s) { out.push({ src: id, status: '失败', note: '数据源不存在' }); return; }
      var pre = preCheck(id);
      if (!pre.ok) {
        s.parseState = '未解析'; s.parseNote = '未执行解析：' + pre.reason; DS.persist();
        out.push({ src: id, name: s.name, status: '未解析', note: pre.reason, objects: 0, fields: 0 });
        DS.audit('解析源数据对象', id + ' ' + s.name, s.parseState, '未执行：' + pre.reason);
        return;
      }
      var res = runAdapter(s);
      var before = objects().filter(function (o) { return o.src === id; }).map(function (o) { return o.id; });
      var changed = [];
      /* 来源内增量（返修 v1.1-05）：按位置比对结构 / 值，只重建受影响对象；未变化的不触碰 */
      var reparsed = [], valueOnly = [], untouched = [];
      res.objects.forEach(function (o) {
        var hit = S.srcObjs.filter(function (x) { return x.id === o.id; })[0];
        if (hit) {
          var dif = fieldDiff(hit, o);
          /* 列序 / 位置变化也是结构变化：rows 与字段索引必须同时更新，否则会错位 */
          if (!dif.length && layoutSig(hit.autoFields || hit.fields || []) !== layoutSig(o.fields || [])) {
            dif = [{ kind: '列序 / 位置变化', code: (o.fields || []).map(function (f) { return f.code; }).join('、') }];
          }
          var rowsChanged = rowsSig(rawRowsOf(hit)) !== rowsSig(o.rows || []);
          if (dif.length) {
            /* 结构变化：重建结构与数据 */
            changed.push({ obj: o.id, name: o.name, diff: dif });
            hit.parseState = o.parseState; hit.lastParseAt = now(); hit.parseToken = newToken(); hit.location = o.location;
            if (o.fields && o.fields.length) hit.autoFields = clone(o.fields);
            hit.parseNote = o.parseNote || ''; hit.totalRows = o.totalRows; hit.missing = false;
            if (o.rows) hit.rows = o.rows;
            hit.rowCount = rowsOf(hit).length;
            reparsed.push({ id: o.id, name: o.name, kind: '结构变化' });
          } else if (rowsChanged) {
            /* 仅值变化：只更新数据批次与行内容，复用有效结构与人工映射 */
            hit.lastParseAt = now(); hit.parseToken = newToken();
            hit.parseState = o.parseState; hit.parseNote = o.parseNote || ''; hit.totalRows = o.totalRows; hit.missing = false;
            if (o.rows) hit.rows = o.rows;
            hit.rowCount = rowsOf(hit).length;
            valueOnly.push({ id: o.id, name: o.name, kind: '仅值变化' });
          } else {
            /* 无变化：不重解析、不触碰字段与数据 */
            untouched.push({ id: o.id, name: o.name, kind: '无变化' });
          }
        } else {
          o.lastParseAt = now(); o.parseToken = newToken(); o.autoFields = clone(o.fields || []); o.rowCount = rowsOf(o).length;
          S.srcObjs.push(o);
          reparsed.push({ id: o.id, name: o.name, kind: '新增对象' });
        }
      });
      if(s.type==='本地文件' && s.files && s.files.length){
        objects().filter(function(o){return o.src===id && !res.objects.some(function(x){return x.id===o.id;});}).forEach(function(o){
          o.missing=true; o.parseState='失败'; o.parseNote='本次未读取到该工作表，保留上次快照。请核对文件与表名。';
          changed.push({obj:o.id,name:o.name,diff:[{kind:'本次缺失',code:o.location}]});
          reparsed.push({ id: o.id, name: o.name, kind: '本次缺失（保留快照）' });
        });
      }
      var nowIds = objects().filter(function (o) { return o.src === id; }).map(function (o) { return o.id; });
      s.parseState = res.status; s.lastParseAt = now(); s.parseNote = res.note; s.mock = res.mock;
      S.parseLog.unshift({ taskId:taskId||"", objectIds:nowIds.slice(), id: uid('PL-', S.parseLog), src: id, at: s.lastParseAt, status: res.status,
        objects: nowIds.length, fields: res.fields || 0, note: res.note, changed: changed, newObjects: nowIds.filter(function (x) { return before.indexOf(x) < 0; }),
        reparsed: reparsed, valueOnly: valueOnly, untouched: untouched });
      DS.persist();
      DS.audit('解析源数据对象', id + ' ' + s.name, '已有对象 ' + before.length + ' 个', res.status + '：对象 ' + nowIds.length + ' 个' + (changed.length ? '｜字段变化 ' + changed.length + ' 项' : ''));
      if (reparsed.length || valueOnly.length) DS.audit('来源内增量解析', '数据源 ' + id + ' ' + s.name, '未改动 ' + untouched.length + ' 个对象',
        '结构变化 / 新增 ' + reparsed.length + ' 个（' + reparsed.map(function (x) { return x.name + '·' + x.kind; }).join('、') + '）' + (valueOnly.length ? ('；仅值更新 ' + valueOnly.length + ' 个') : '') + '；未触碰 ' + untouched.length + ' 个');
      out.push({ src: id, name: s.name, status: res.status, note: res.note, objects: nowIds.length, fields: res.fields || 0,
        detail: res.detail || [], changed: changed, mock: res.mock, reparsed: reparsed, valueOnly: valueOnly, untouched: untouched });
    });
    DS.bust();
    return out;
  }
  function fieldDiff(oldObj, newObj) {
    var out = [], oldF = oldObj.autoFields || oldObj.fields || [], newF = newObj.fields || [];
    var oldMap = {}; oldF.forEach(function (f) { oldMap[f.code] = f; });
    newF.forEach(function (f) {
      var o = oldMap[f.code];
      if (!o) out.push({ code: f.code, kind: '新增字段' });
      else if (o.type !== f.type) out.push({ code: f.code, kind: '类型变化 ' + o.type + ' → ' + f.type });
    });
    var newMap = {}; newF.forEach(function (f) { newMap[f.code] = f; });
    oldF.forEach(function (f) { if (!newMap[f.code]) out.push({ code: f.code, kind: '字段消失' }); });
    return out;
  }
  /* 适配器：本地文件=真实前端解析（内置演示源用已备好的结果）；外围系统 / API=模拟适配器（明确标注） */
  /* JSON 文本 → 表结构（数组取首元素键；对象按键值各成一行） */
  function jsonSheet(text, name) {
    var v = JSON.parse(text), arr = null;
    if (Array.isArray(v)) arr = v;
    else if (v && typeof v === 'object') {
      var k0 = Object.keys(v).filter(function (k) { return Array.isArray(v[k]); })[0];
      if (k0) arr = v[k0]; else arr = Object.keys(v).map(function (k) { return { key: k, value: typeof v[k] === 'object' ? JSON.stringify(v[k]) : String(v[k]) }; });
    } else arr = [{ value: String(v) }];
    var head = [];
    arr.slice(0, 50).forEach(function (it) { if (it && typeof it === 'object') Object.keys(it).forEach(function (k) { if (head.indexOf(k) < 0) head.push(k); }); });
    if (!head.length) head = ['value'];
    var rows = arr.map(function (it) {
      return head.map(function (k) {
        var x = it && it[k];
        if (x === null || x === undefined) return '';
        return typeof x === 'object' ? JSON.stringify(x) : String(x);
      });
    });
    var fields = XL ? XL.profile(head, rows) : [];
    var pk = XL ? XL.pkCandidates(head, rows, fields) : [];
    return { name: name, head: head, rows: rows, rowCount: rows.length, colCount: head.length, fields: fields, pkCandidates: pk };
  }
  /* Markdown → 知识文档结构（标题层级 / 标题 / 内容，表格识别为结构化片段） */
  function mdSheet(text, name) {
    var lines = String(text).replace(/\r/g, '').split('\n'), rows = [];
    lines.forEach(function (ln) {
      var h = /^(#{1,6})\s+(.*)$/.exec(ln);
      if (h) { rows.push([h[1].length + ' 级标题', h[2].trim(), '']); return; }
      if (/^\s*\|/.test(ln)) {
        var cells = ln.split('|').map(function (x) { return x.trim(); }).filter(function (x) { return x !== ''; });
        if (!/^[-:\s|]+$/.test(ln)) rows.push(['表格', cells[0] || '', cells.slice(1).join(' | ')]);
        return;
      }
      if (ln.trim()) rows.push(['正文', ln.trim(), '']);
    });
    var head = ['标题层级', '标题', '内容'], fields = XL ? XL.profile(head, rows) : [];
    return { name: name, head: head, rows: rows.slice(0, 500), rowCount: rows.length, colCount: 3, fields: fields, pkCandidates: [] };
  }
  /* 统一入口：按扩展名解析本机文件（浏览器与 Node 通用） */
  function parseLocalFile(name, content) {
    var ext = (String(name).split('.').pop() || '').toLowerCase();
    if (ext === 'xlsx' || ext === 'xls' || ext === 'csv') {
      return XL.parse(content, name).then(function (r) { return { name: name, kind: r.kind, sheets: r.sheets }; })
        .catch(function (e) { return { name: name, error: String((e && e.message) || e) }; });
    }
    var text = typeof content === 'string' ? content : (function () { try { return new TextDecoder('utf-8').decode(content); } catch (e) { return String(content); } })();
    if (ext === 'json') { try { return Promise.resolve({ name: name, kind: 'json', sheets: [jsonSheet(text, name)] }); } catch (e) { return Promise.resolve({ name: name, error: 'JSON 解析失败：' + ((e && e.message) || e) }); } }
    if (ext === 'md' || ext === 'markdown') return Promise.resolve({ name: name, kind: 'md', sheets: [mdSheet(text, name)] });
    return Promise.resolve({ name: name, error: '不支持的文件格式（支持 ' + LOCAL_EXT.join(' / ') + '）' });
  }
  /* 由前端解析结果（xlsx / csv / json / md）生成源数据对象 */
  function localObjs(srcId, files) {
    var objs = [], failed = [], seq = 0;
    var known = objects().filter(function(o){return o.src===srcId;});
    known.forEach(function(o){seq=Math.max(seq,Number(o.id.split('-F').pop())||0);});
    (files || []).forEach(function (f) {
      if (f.error) { failed.push({ file: f.name, reason: f.error }); return; }
      (f.sheets || []).forEach(function (sh) {
        var location=f.name+' / '+(sh.name||'Sheet');
        if(!sh.fields || !sh.fields.length || !(sh.rows||[]).length || objs.some(function(x){return x.location===location;})){
          failed.push({file:location,reason:'空表或重复位置，已跳过'}); return;
        }
        var previous=known.find(function(x){return x.location===location;});
        var objectId=previous?previous.id:srcId+'-F'+(++seq);
        var pk = (sh.pkCandidates || [])[0] || null;
        var pkCols = pk ? pk.cols : [];
        /* CSV / 单表文件：表名为 Sheet1 这类通用名时，对象名回退到文件名，便于判断每行代表什么（位置仍保留文件名 / Sheet 以便追溯） */
        var genericName = /^(sheet\s*\d*|工作表\s*\d*)$/i.test(String(sh.name || '').trim());
        var displayName = (genericName && (f.sheets || []).length === 1) ? String(f.name).replace(/\.[^.]+$/, '') : (sh.name || f.name);
        var fields = (sh.fields || []).map(function (fl) {
          return F(fl.name, fl.name, '表头识别' + (fl.blankRate ? '（空值率 ' + fl.blankRate + '%）' : ''), fl.type,
            pkCols.indexOf(fl.col) >= 0 && pkCols.length === 1, pkCols.length === 1 && pkCols.indexOf(fl.col) >= 0,
            fl.name, String(fl.name).toLowerCase().replace(/[^a-z0-9\u4e00-\u9fa5]/g, '_'), '文件表头 + 类型推断');
        });
        objs.push({ id: objectId, totalRows: sh.rows.length, src: srcId, name: displayName, sysType: '本地文件', sysName: '本地文件系统',
          location: f.name + ' / ' + (sh.name || 'Sheet'), kind: f.kind === 'md' ? '知识文档' : '结构化数据',
          parseState: '成功', fields: fields, rows: (sh.rows || []).slice(0, 2000), mock: false,
          parseNote: '前端真实解析：' + f.name + (f.kind ? '（' + f.kind + '）' : '') });
      });
    });
    return { objects: objs, failed: failed };
  }
  function runAdapter(s) {
    if (s.type === '本地文件') {
      if (s.files && s.files.length) {
        var lr = localObjs(s.id, s.files);
        return { status: lr.failed.length ? '部分成功' : (lr.objects.length ? '成功' : '无可识别对象'), fields: 0, mock: false, objects: lr.objects,
          note: '扫描到 ' + s.files.length + ' 个文件：识别出 ' + lr.objects.length + ' 个数据对象'
            + (lr.failed.length ? ('；' + lr.failed.length + ' 个文件解析失败（' + lr.failed.map(function (x) { return x.file + '：' + x.reason; }).join('；') + '）') : ''),
          detail: lr.objects.map(function (o) { return { name: o.name, ok: true, note: o.location }; })
            .concat(lr.failed.map(function (x) { return { name: x.file, ok: false, note: x.reason }; })) };
      }
      var existing = OBJ_SEED.filter(function (o) { return o.src === s.id; });
      if (existing.length) return { status: s.id === 'SRC-LOCAL-02' ? '无可识别对象' : '成功', fields: 0,
        note: s.id === 'SRC-LOCAL-02' ? '目录内未发现可识别的文件（支持 xls / xlsx / csv / json / md）'
          : '扫描到 8 个文件：7 个结构化 Excel 解析成功 + 1 个 Markdown 识别为知识文档；0 个失败', mock: false,
        objects: existing, detail: existing.map(function (o) { return { name: o.name, ok: true, note: o.location }; }) };
      return { status: '无可识别对象', fields: 0, note: '文件夹内未发现可识别文件', mock: false, objects: [] };
    }
    if (s.type === '外围系统') {
      var ex = objects().filter(function (o) { return o.src === s.id; });
      if (!ex.length) ex = OBJ_SEED.filter(function (o) { return o.src === s.id; });
      var badN = ex.filter(function (o) { return o.parseState === '无法访问'; }).length;
      if (ex.length) return { status: '成功', fields: 0, mock: true,
        note: '按 SAP 适配知识（模块 ' + (s.config.modules || []).join(' / ') + '）发现 ' + ex.length + ' 个候选对象：' + (ex.length - badN) + ' 个解析成功' + (badN ? ('，' + badN + ' 个无权限访问（权限未补齐前保持无法访问）') : ''),
        objects: ex.map(function (o) { var c = clone(o); if (o.parseState !== '无法访问') c.parseState = '成功'; return c; }),
        detail: ex.map(function (o) { return { name: o.name, ok: o.parseState !== '无法访问', note: (o.parseState === '无法访问' ? '无法访问：STKO / STPO 权限未补齐' : '成功') + ' · ' + o.location }; }) };
      /* v0.30：新接入的外围系统按「模块→表目录」发现候选对象（MOCK，如实标注），保证接入→解析主流程可演示 */
      var CAT = [{ tpl: 'SA-MAT', mods: ['MM'] }, { tpl: 'SA-SUP', mods: ['MM'] }, { tpl: 'SA-INV', mods: ['MM', 'WM'] }, { tpl: 'SA-PO', mods: ['MM', 'SD'] }, { tpl: 'SA-BOM', mods: ['PP'] }];
      var mods = s.config.modules || [];
      var pick = CAT.filter(function (c) { return mods.some(function (m) { return c.mods.indexOf(m) >= 0; }); });
      if (!pick.length) return { status: '成功', fields: 0, mock: true, note: '按适配知识未发现与所选模块匹配、且当前账号可访问的对象', objects: [] };
      var found = pick.map(function (c, i) {
        var t = OBJ_SEED.filter(function (o) { return o.id === c.tpl; })[0];
        var o = clone(t);
        o.id = s.id + '-M' + (i + 1); o.src = s.id; o.parseState = '成功'; o.mock = true;
        o.parseNote = 'MOCK 适配器按模块 ' + mods.join(' / ') + ' 发现（演示数据，非真实 SAP 查询）';
        return o;
      });
      return { status: '成功', fields: 0, mock: true,
        note: '按 SAP 适配知识（模块 ' + mods.join(' / ') + '）发现 ' + found.length + ' 个候选对象，全部解析成功（MOCK）',
        objects: found, detail: found.map(function (o) { return { name: o.name, ok: true, note: '成功 · ' + o.location }; }) };
    }
    if (s.id === 'SRC-API-01') return { status: '失败', fields: 0, mock: true, note: '解析失败：认证失败（HTTP 401 Unauthorized）；请更新 Token 后重新解析', objects: [] };
    return { status: '无可识别对象', fields: 0, mock: true, note: '接口未配置完整，未发现可识别的业务对象', objects: [] };
  }
  /* ---------------- 对外：源数据对象与字段（含人工修正） ---------------- */
  function objects() { return ensureSeed().srcObjs; }
  function object(id) { return objects().filter(function (o) { return o.id === id; })[0] || null; }
  function editKey(objId, code) { return objId + '|' + code; }
  /* 自动解析结果（原始，不被人工修改覆盖） */
  function autoFields(objId) { var o = object(objId); if (!o) return []; return o.autoFields || o.fields || []; }
  /* 当前生效字段 = 自动解析结果 + 人工修正 */
  function fields(objId) {
    var S = ensureSeed(), auto = autoFields(objId);
    return auto.map(function (f) {
      var e = S.fieldEdit[editKey(objId, f.code)];
      var r = {}; Object.keys(f).forEach(function (k) { r[k] = f[k]; });
      if (e) {
        Object.keys(e).forEach(function (k) { if (k !== 'at') r[k] = e[k]; });
        r.manual = true; r.manualAt = e.at;
      } else r.manual = false;
      return r;
    });
  }
  function saveFields(objId, edits) {
    var S = ensureSeed(), o = object(objId); if (!o) return { err: '对象不存在' };
    if (o.parseState === '无法访问') return { err: '该对象解析未完成（无法访问），无字段可维护' };
    var n = 0;
    (edits || []).forEach(function (e) {
      if (!e || !e.code) return;
      S.fieldEdit[editKey(objId, e.code)] = { name: e.name, desc: e.desc, type: e.type, pk: !!e.pk, req: !!e.req,
        semantic: e.semantic, semanticName: e.semanticName, note: e.note || '', at: now() };
      n++;
    });
    DS.persist();
    DS.audit('人工修正字段', '源数据对象 ' + objId + ' ' + o.name, '自动解析结果', '人工修正 ' + n + ' 个字段（原始解析记录保留）');
    return { ok: n };
  }
  function restoreAuto(objId) {
    var S = ensureSeed(), o = object(objId); if (!o) return { err: '对象不存在' };
    var n = 0;
    Object.keys(S.fieldEdit).forEach(function (k) { if (k.indexOf(objId + '|') === 0) { delete S.fieldEdit[k]; n++; } });
    DS.persist();
    DS.audit('恢复自动解析结果', '源数据对象 ' + objId + ' ' + o.name, '人工修正 ' + n + ' 个字段', '已恢复为自动解析结果');
    return { ok: n };
  }
  function manualCount(objId) { var S = ensureSeed(); return Object.keys(S.fieldEdit).filter(function (k) { return k.indexOf(objId + '|') === 0; }).length; }
  /* ---------------- 业务对象绑定（字段来源关联，供模块03 / 04 使用） ----------------
   * 业务对象 ← 源数据对象：直接映射或按业务规则合成（derived），由业务建模阶段决定如何组织。 */
  var OBJ_MAP = [
    { obj: 'OBJ-MAT', name: '物料', srcObj: 'LO-MAT', key: ['物料编码'], attrs: ['物料编码', '物料描述', '物料类型', '基本单位', '工厂', '毛重(kg)', '状态'], alt: ['SA-MAT'] },
    { obj: 'OBJ-SUP', name: '供应商', srcObj: 'LO-SUP', key: ['供应商编码'], attrs: ['供应商编码', '供应商名称', '国家/地区', '付款条件', '状态'], alt: ['SA-SUP'] },
    { obj: 'OBJ-SKU', name: 'SKU', srcObj: 'LO-SKU', key: ['SKU编码'], attrs: ['SKU编码', 'SKU描述', '产品类别', '品牌', '工厂'] },
    { obj: 'OBJ-BOM', name: 'BOM', srcObj: 'LO-BOM', key: ['父项SKU编码', '组件物料编码'], attrs: ['父项SKU编码', '组件物料编码', '组件数量', '单位', '工厂'] },
    { obj: 'OBJ-INV', name: '库存记录', srcObj: 'LO-INV', key: ['物料编码', '工厂', '库存地点', '批次号'], attrs: ['物料编码', '工厂', '库存地点', '现有库存数量', '批次号', '库龄天数'], alt: ['SA-INV'] },
    { obj: 'OBJ-INVCHG', name: '库存变动', srcObj: 'LO-CHG', key: ['记录编号'], attrs: ['记录编号', '物料编码', '消耗期间', '消耗数量', '领用部门'] },
    { obj: 'OBJ-POITEM', name: '采购订单行', srcObj: 'LO-PO', key: ['采购订单号', '订单行号'],
      attrs: ['采购订单号', '订单行号', '物料编码', '订单数量', '计划交期', '到货数量'], alt: ['SA-PO'] },
    { obj: 'OBJ-PO', name: '采购订单', derive: { src: 'LO-PO', groupBy: ['采购订单号'], attrs: ['采购订单号', '供应商编码', '供应商名称', '订单日期'], count: '订单行数' }, alt: ['SA-PO'] },
    { obj: 'OBJ-FAC', name: '工厂', derive: { src: 'LO-INV', groupBy: ['工厂'], attrs: ['工厂'] } },
    { obj: 'OBJ-LOC', name: '库存地点', derive: { src: 'LO-INV', groupBy: ['工厂', '库存地点'], attrs: ['工厂', '库存地点'] } },
    { obj: 'OBJ-RCV', name: '收货记录', derive: { src: 'LO-PO', filter: ['到货数量', '>0'], groupBy: ['采购订单号', '订单行号'], attrs: ['采购订单号', '订单行号', '物料编码', '到货数量', '交付状态'] } },
    { obj: 'OBJ-QC', name: '质量检验记录', derive: { src: 'LO-INV', filter: ['批次号', '!='], groupBy: ['物料编码', '批次号'], attrs: ['物料编码', '批次号', '现有库存数量'] } },
    { obj: 'OBJ-ALT', name: '物料替代关系', derive: { src: 'LO-MAT', groupBy: ['物料描述'], attrs: ['物料描述'] } },
    { obj: 'OBJ-SUP-MAT', name: '供应商供货关系', derive: { src: 'LO-PO', groupBy: ['供应商编码', '物料编码'], attrs: ['供应商编码', '物料编码', '单价(元)'] } }
  ];
  function bindings() { return OBJ_MAP.concat(st().flowObjects || []); }
  /* v0.24：业务对象来源来自显式声明（st().objSrc），不再由代码隐式默认挑一个 */
  function declOf(obj) { ensureSeed(); return (st().objSrc || {})[obj] || null; }
  function seedOf(obj) { return bindings().filter(function (x) { return x.obj === obj; })[0] || null; }
  function bindingOf(obj) {
    var seed = seedOf(obj), d = declOf(obj);
    if (!seed) return null;
    var base = { obj: obj, name: seed.name, seedSrcObj: seed.srcObj || '', derive: seed.derive || null,
      seedAttrs: seed.attrs || [], seedKey: seed.key || [], alt: seed.alt || [] };
    if (!d || !d.declared) { base.declared = false; base.srcObj = ''; base.ds = ''; base.rows = 0; base.fields = []; return base; }
    base.declared = true;
    base.srcObj = d.srcObj || '';
    base.ds = d.srcObj || (seed.derive ? seed.derive.src : '');
    base.key = seed.key || (seed.derive ? (seed.derive.groupBy || seed.derive.key || []) : []);
    base.fields = (seed.attrs || seed.derive.attrs).map(function (c) {
      var ref=(d.refs||[]).find(function(x){return x.attr===c;});
      return ref || {attr:c,field:c,source:base.ds};
    });
    base.refs = (d.refs || []);
    base.note = d.note || '';
    base.declaredBy = d.declaredBy || '';
    base.declaredAt = d.declaredAt || '';
    var t = base.srcObj ? object(base.srcObj) : (seed.derive ? object(seed.derive.src) : null);
    base.rows = t ? rowsOf(t).length : 0;
    return base;
  }
  function declareSource(obj, srcObj, opts) {
    ensureSeed();
    var S = st(), o = object(srcObj);
    if (!seedOf(obj)) return { err: '该业务对象不在模型引用清单内' };
    if (srcObj && !o) return { err: '源数据对象不存在：' + srcObj };
    if (srcObj && o.kind === '知识文档') return { err: '知识文档不参与结构化实例化，不能作为业务对象来源' };
    if (srcObj && !fields(srcObj).length) return { err: '该源数据对象没有可用字段（解析未完成）' };
    var before = S.objSrc[obj] ? (S.objSrc[obj].srcObj || '（未声明）') : '（未声明）';
    S.objSrc[obj] = { srcObj: srcObj || '', refs: (opts && opts.refs) || [], declared: !!srcObj,
      declaredBy: '用户声明', declaredAt: now(), note: (opts && opts.note) || '' };
    DS.persist();
    DS.audit(srcObj ? '声明业务对象来源' : '取消声明业务对象来源', '业务对象 ' + obj, before, (srcObj || '（未声明）') + (opts && opts.refs ? ' · '+opts.refs.map(function(r){return r.attr+' ← '+r.source+'.'+r.field;}).join('，') : ''));
    return { ok: true };
  }
  function ruleNote() {
    return '平台规则：来源不同的相同数据对象原样保留 —— 不自动合并、不做名称去重、不隐式挑选来源；业务对象的来源必须在「业务对象管理 → 字段来源关联」中显式声明，未声明的业务对象不参与实例化。';
  }
  /* 取业务对象的实例行（直接映射或按规则合成） */
  function instancesOf(obj) {
    var b = bindingOf(obj); if (!b) return { fields: [], rows: [], declared: false };
    if (!b.declared) return { fields: [], rows: [], declared: false, reason: '业务对象未声明来源（未声明不实例化）' };
    if (global.MF && b.declared) return global.MF.instances(b);
    if (b.srcObj) {
      var o = object(b.srcObj); if (!o) return { fields: [], rows: [] };
      var fs = fields(o.id), idx = {}, rows = rowsOf(o);
      fs.forEach(function (f, i) { idx[f.code] = i; });
      var sel = (b.seedAttrs || []).map(function (c) { var ff = fs.filter(function (x) { return x.code === c; })[0] || {}; return { code: c, name: ff.name || c, i: idx[c] }; });
      return { declared: true, fields: sel, rows: effRows(o).map(function (r) { return sel.map(function (s) { return s.i === undefined ? '' : String(r[s.i] === undefined ? '' : r[s.i]); }); }), srcObj: o };
    }
    var d = b.derive, o2 = object(d.src);
    if (!o2) return { fields: [], rows: [] };
    var fs2 = fields(d.src), idx2 = {}, rows2 = effRows(o2);
    fs2.forEach(function (f, i) { idx2[f.code] = i; });
    var gb = d.groupBy || d.key || [];
    var kIdx = gb.map(function (c) { return idx2[c]; }), seen = {}, out = [];
    rows2.forEach(function (r) {
      if (d.filter) {
        var fi = idx2[d.filter[0]], v = String(r[fi] === undefined ? '' : r[fi]);
        if (d.filter[1] === '>0') { if (!(parseFloat(v) > 0)) return; }
        else if (d.filter[1] === '!=') { if (v === '' || v === d.filter[2]) return; }
      }
      var ks = kIdx.map(function (i) { return String(r[i] === undefined ? '' : r[i]); });
      if (ks.some(function (x) { return x === ''; })) return;
      var k = ks.join('|'); if (seen[k]) return; seen[k] = 1;
      var cells = ks.slice();
      (d.attrs || []).forEach(function (c) { if (gb.indexOf(c) >= 0) return; var i = idx2[c]; cells.push(i === undefined ? '' : String(r[i] === undefined ? '' : r[i])); });
      out.push(cells);
    });
    var cols = gb.slice().concat((d.attrs || []).filter(function (c) { return gb.indexOf(c) < 0; }));
    return { declared: true, fields: cols.map(function (c) { return { code: c, name: c, i: idx2[c] }; }), rows: out, srcObj: o2 };
  }
  /* 供 DS 的「源数据对象 = 数据基准」使用：输出统一形状（code/name/ver/fields/rows/src/enabled） */
  function asBasis() {
    return objects().filter(function (o) { return o.kind === '结构化数据' && !o.missing && o.parseState !== '无法访问' && rowsOf(o).length; })
      .map(function (o) {
        var s = source(o.src) || {};
        return { code: o.id, id: o.id, name: o.name + '（' + (s.type || '') + ' · ' + (o.sysName || '') + '）', ver: '解析结果 ' + (o.lastParseAt || '').slice(0, 10),
          domain: s.type || '', rows: effRows(o), src: [o.src], enabled: true, note: o.location + (o.mock ? '｜模拟适配器（MOCK）' : ''),
          obj: o, fields: fields(o.id).map(function (f) { return { code: f.code, name: f.name, type: f.type, req: !!f.req, key: !!f.pk, sem: f.semantic || '' }; }) };
      });
  }
  DS.reg = { localObjs: localObjs, parseLocalFile: parseLocalFile, jsonSheet: jsonSheet, mdSheet: mdSheet, SRC_TYPES: SRC_TYPES, SAP_MODULES: SAP_MODULES, LOCAL_EXT: LOCAL_EXT, dump: function () { return clone(ensureSeed()); },
    sources: sources, source: source, draft: draft, validate: validate, add: add, update: update, remove: remove, removeForce: removeForce,
    removeObject: removeObject, removeObjectForce: removeObjectForce, setObjectEnabled: setObjectEnabled, copyObject: copyObject, renameObject: renameObject, copySource: copySource, businessRefsOfDataObject: businessRefsOfDataObject, businessRefsOfSource: businessRefsOfSource, removeBatch: removeBatch, removeBatchForce: removeBatchForce,
    toggle: toggle, testConn: testConn, preCheck: preCheck, reparseNote: reparseNote, parse: parse, parseLog: function () { return ensureSeed().parseLog; },
    objects: objects, object: object, fields: fields, autoFields: autoFields, saveFields: saveFields, restoreAuto: restoreAuto, manualCount: manualCount,
    rowsOf: rowsOf, effRows: effRows, bindings: bindings, ruleNote: ruleNote, declOf: declOf, declareSource: declareSource, grantAccess: grantAccess,
    rawRowsOf: rawRowsOf, fieldSrc: fieldSrc, fieldSrcMeta: fieldSrcMeta, srcColumns: srcColumns, resolveFieldSrc: resolveFieldSrc, saveFieldSrc: saveFieldSrc,
    structSig: structSig, candIndexes: candIndexes,
    declaredList: function () { ensureSeed(); var S2 = st(); return Object.keys(S2.objSrc || {}).map(function (k) { return { obj: k, declared: !!S2.objSrc[k].declared, srcObj: S2.objSrc[k].srcObj || '', refs: S2.objSrc[k].refs || [], note: S2.objSrc[k].note || '', declaredBy: S2.objSrc[k].declaredBy || '', declaredAt: S2.objSrc[k].declaredAt || '' }; }); }, bindingOf: bindingOf, instancesOf: instancesOf, asBasis: asBasis };
  ensureSeed();
})(typeof window !== 'undefined' ? window : (typeof global !== 'undefined' ? global : this));
