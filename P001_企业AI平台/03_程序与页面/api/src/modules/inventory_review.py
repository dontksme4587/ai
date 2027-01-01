"""Evidence from one formal inventory snapshot. No allocation or execution."""
from collections import defaultdict
from datetime import date
from decimal import Decimal, InvalidOperation
import hashlib
import json

from engine import ApiError


def number(value):
    try:
        n = Decimal(str(value))
        return n if n.is_finite() else None
    except InvalidOperation:
        return None


def day(value):
    try:
        return date.fromisoformat(str(value))
    except ValueError:
        return None


def inventory_formula(cfg):
    nodes = cfg.get('nodes', [])
    return (cfg.get('dim') == 'plant_id' and len(nodes) == 2 and cfg.get('root') == 1
            and nodes[0].get('window', {}).get('field') == 'snapshot_date'
            and nodes[1].get('k') == 'sum' and nodes[1].get('args') == [[0, 'inventory_amount']])


def related(bindings, edges, root, fields):
    # A matching field name alone does not establish a model path.
    targets = [e['b'] for e in edges if e['a'] == root and e.get('card') == '1:N'
               and e.get('keys') == [['material_id', 'material_id']] and not e.get('conditions')
               and fields <= set(bindings[e['b']]['attributes'])]
    return targets[0] if len(targets) == 1 else None


def classify(item, cutoff):
    facts, risks, gaps, against = [], [], [], []
    snap = item['stock']
    amount = number(snap.get('inventory_amount'))
    qty = number(snap.get('on_hand_qty'))
    held = number(snap.get('reserved_qty'))
    facts.append('快照行库存金额 '+str(snap['inventory_amount'])+' '+item['unit'])
    phase = item.get('lifecycle')
    if phase:
        facts.append('主数据生命周期：'+phase+'（未证明历史生效日）')
    else:
        gaps.append('无法核实物料主数据或生命周期。')
    if held is not None and held > 0:
        against.append('快照存在预留 '+str(held)+' '+item['stockUnit']+'，须确认用途。')
    if held is None or qty is None or not item.get('stockUnit'):
        gaps.append('在手、预留或数量单位不完整。')
    if amount is not None and qty is not None and amount > 0 and qty > 0 and phase in ('停产','待替代'):
        risks.append('生命周期与现存库存可能不协调，请先核实售后保留和切换安排。')
        against.append('停产或切换期间仍可能需要保有库存。')
    for field in ('last_issue_date','last_receipt_date'):
        if not day(snap.get(field)) or day(snap[field]) > cutoff:
            gaps.append('快照最近收发日期缺失、无效或晚于截止日。')
            break
    issues = item.get('issues')
    if issues is None:
        gaps.append('消耗关系或身份不可核实。')
    elif not issues:
        gaps.append('截止日内无消耗匹配记录，不能视为零消耗。')
    else:
        last = max(row['issue_date'] for row in issues)
        facts.append('已读取明细末日 '+last+'，仅代表匹配记录。')
        if day(last) != day(snap.get('last_issue_date')):
            gaps.append('最近消耗日期冲突：快照 '+str(snap.get('last_issue_date'))+'，明细 '+last+'。请核对口径。')
        amounts = [number(row.get('issue_qty')) for row in issues]
        if None in amounts:
            gaps.append('消耗数量缺失，不能判断合计。')
        elif all(q == 0 for q in amounts):
            facts.append('已匹配的消耗行数量均为零，仅代表已读取行。')
        if any(q is not None and q > 0 for q in amounts):
            against.append('有正向消耗记录，不能把整项库存认定为呆滞。')
    gaps.append('未证明消耗明细完整覆盖，不能推断长期无需求。')
    batches = item.get('batches')
    if batches:
        oldest = min(day(row['receipt_date']) for row in batches)
        facts.append(f'已匹配批次最早入库日 {oldest}，距截止日 {(cutoff-oldest).days} 天。')
        quantities = [number(row.get('remaining_qty')) for row in batches]
        prices = [number(row.get('unit_price')) for row in batches]
        if None in quantities+prices or qty != sum(quantities) or amount != sum(q*p for q,p in zip(quantities,prices)):
            gaps.append('批次数量或金额与快照无法对齐。')
        else:
            facts.append('同厂同料批次数量和金额与快照相符。')
        if day(snap.get('last_receipt_date')) and max(day(row['receipt_date']) for row in batches) > day(snap['last_receipt_date']):
            gaps.append('存在晚于快照最近收货日的批次。')
    else:
        gaps.append('无法核实同厂批次与库存的对应。')
    gaps.extend(['批次余额时点和可用状态未核实；不能只凭库龄认定呆滞。',
                 '采购收货厂及逐笔收货未核实，不分摊订单。',
                 '缺未来需求、可用库存与保留量，不能计算安全削减量。'])
    checks=[]
    if risks:
        checks.append('计划与售后核实停产或替代生效日、维修需求和保留义务')
    if held is not None and held > 0:
        checks.append('预留申请人确认用途与释放条件')
    if not issues or any('消耗日期冲突' in g for g in gaps):
        checks.append('仓储核实发退料覆盖期与最近过账日期')
    if not batches or any('批次数量' in g or '晚于快照' in g for g in gaps):
        checks.append('仓储与质量人员核对批次余额、状态和收货时间')
    return dict(facts=facts, suspected=risks, insufficient=gaps, counter=against,
                nextStep='；'.join(checks or ['计划人员核实未来需求，仓储核实可用量'])+'。')


def collect(reader, pin, graph, node, scope, formula, total):
    if not inventory_formula(formula):
        return None
    cutoff = day(scope.get('cutoff'))
    if not cutoff:
        raise ApiError(422,'BAD_DATE','快照截止日无效。')
    bindings = {b['node']:b for b in pin['bindings']}
    root = bindings[node]['parent']
    edges = graph['edges']
    if (root not in bindings or bindings[root]['identity'] != ['material_id']
            or related(bindings,edges,root,{'inventory_amount','snapshot_date','plant_id'}) != node):
        return dict(unavailable='物料、工厂或正式关系不明确，不能形成物料结论。')
    plant = scope['group']
    rows = [x for x in reader.paths[node] if x.get('plant_id') == plant and day(x.get('snapshot_date')) == cutoff]
    if not rows or any(not r.get('material_id') or number(r.get('inventory_amount')) is None for r in rows):
        return dict(unavailable='库存身份或金额缺失。')
    if len({x['material_id'] for x in rows}) != len(rows) or sum(number(x['inventory_amount']) for x in rows) != number(total):
        return dict(unavailable='物料明细重复或与正式金额不一致。')

    def project(idx, row, fields):
        origin = reader.locations.get((idx,id(row)))
        if not origin:
            return None
        return dict({k:row.get(k) for k in fields},node=idx,origin=origin)

    def details(fields, when):
        idx = related(bindings,edges,root,set(fields)|{'plant_id','material_id'})
        if idx is None:
            return {}
        by_material = defaultdict(list)
        invalid = set()
        for row in reader.paths[idx]:
            key = row.get('material_id')
            if not key or not row.get('plant_id'):
                return {}
            if row['plant_id'] != plant:
                continue
            stamp = day(row.get(when))
            evidence = project(idx,row,fields+['material_id','plant_id'])
            if not stamp or not evidence or (stamp > cutoff and when == 'receipt_date'):
                invalid.add(key)
            elif stamp <= cutoff:
                by_material[key].append(evidence)
        return {r['material_id']:by_material[r['material_id']] for r in rows if r['material_id'] not in invalid}

    issues = details(['issue_date','issue_qty'],'issue_date')
    batches = details(['receipt_date','remaining_qty','unit_price','batch_id'],'receipt_date')
    masters = {r['material_id']:project(root,r,['material_id','unit','lifecycle_status']) for r in reader.paths[root]}
    items = []
    for row in rows:
        key = row['material_id']
        master = masters.get(key) or {}
        stock = project(node,row,['material_id','plant_id','snapshot_date','inventory_amount','on_hand_qty',
                                  'reserved_qty','last_issue_date','last_receipt_date'])
        if not stock:
            return dict(unavailable='库存行来源无法定位。')
        item = dict(material=key,plant=plant,stock=stock,master=master,lifecycle=master.get('lifecycle_status'),
                    stockUnit=master.get('unit') or '',unit=scope['unit'],issues=issues.get(key),batches=batches.get(key))
        item.update(classify(item,cutoff))
        items.append(item)
    return dict(items=items,coverage='快照截止日及同次读取中不晚于截止日的明细；历史起点与完整性未知。',
                applicability='仅用于整组人工核查。先确认需求与保留条件，避免误减保供库存。')


def validate_files(h,pin,hashes):
    for binding in pin['bindings']:
        for table in binding['tables']:
            version = h.objengine.store.get_version(table['id'],table['version'])
            try:
                actual = hashlib.sha256((h.objengine.data_dir/version['rows_path']).read_bytes()).hexdigest() if version else None
            except OSError:
                actual = None
            if not actual or actual != hashes.get(table['id']):
                raise ApiError(409,'STALE_EVIDENCE','来源行已变化，请重新正式查询。')
