"""Deterministic decision-model execution.

The model receives a versioned contract. An LLM may explain the output, but it
never supplies quantities, weights or feasibility decisions.
"""
import math
from itertools import product
from decimal import Decimal
from engine import ApiError
import capability_runtime as runtime

def require(ok, message, code='DECISION_INVALID'):
    if not ok:
        raise ApiError(422, code, message)

def define(body):
    require(isinstance(body, dict) and isinstance(body.get('name'), str) and body['name'].strip(), '请填写决策模型名称。')
    weights = body.get('weights', {})
    require(isinstance(weights, dict) and all(type(v) in (int, float) and math.isfinite(v) for v in weights.values()), '权重必须是数字。')
    require(body.get('objective','maximize')=='maximize','当前求解器只支持净收益最大化。')
    return {'name': body['name'].strip(), 'version': int(body.get('version', 1)), 'weights': weights,
            'objective': body.get('objective', 'maximize'), 'model_id': body.get('model_id')}

def _number(v, field):
    try: return float(Decimal(str(v)))
    except Exception: raise ApiError(422, 'DECISION_MISSING', '缺少可计算的 '+field+'。') from None

def _line_score(option, weights):
    benefit = _number(option.get('benefit'), '收益')
    cost = _number(option.get('cost'), '成本')
    risk = _number(option.get('risk', 0), '风险')
    return benefit * float(weights.get('benefit', 1)) - cost * float(weights.get('cost', 1)) - risk * float(weights.get('risk', 1))

@runtime.governed('DECISION.SOLVE')
def solve(task):
    params, constraints = task.get('params', {}), task.get('constraints', {})
    model = params.get('model') or {}
    weights = model.get('weights') or {}
    lines = params.get('lines')
    require(isinstance(lines, list) and lines, '决策模型缺少对象候选方案。')
    require(isinstance(constraints, dict), '约束格式无效。')
    budget = constraints.get('budget')
    if budget is None: return degraded(task, ['缺少预算上限，无法判断可行方案。'])
    budget = _number(budget, '预算上限')
    limit = constraints.get('limits', {}) or {}
    for line in lines:
        require(isinstance(line.get('options'), list) and line['options'], '每个对象至少需要一个候选动作。')
        if line.get('commitment') is None and any(o.get('commitment') is None for o in line['options']):
            return degraded(task, ['缺少关键承诺，无法形成完整可执行推荐。'])
        for option in line['options']:
            for field in ('quantity', 'cost', 'benefit'):
                if option.get(field) is None: return degraded(task, ['候选方案缺少'+field+'，只能给出局部分析。'])
    combos=[]
    for chosen in product(*(x['options'] for x in lines)):
        cost=sum(_number(o['cost'], '成本') for o in chosen)
        resources={}
        for o in chosen:
            for k,v in (o.get('resources') or {}).items(): resources[k]=resources.get(k,0)+_number(v,k)
        reasons=[]
        if cost > budget: reasons.append('预算超过上限 '+str(budget))
        for k,v in limit.items():
            if resources.get(k,0)>_number(v,k): reasons.append(k+'超过上限')
        score=sum(_line_score(o, weights) for o in chosen)
        combos.append((not reasons, score, cost, resources, chosen, reasons))
    feasible=[x for x in combos if x[0]]
    if not feasible:
        return {'method':'MILP', 'recommended':False, 'feasible':False, 'ranked':[], 'intervals':[],
                'infeasible_reasons':sorted({r for x in combos for r in x[5]}), 'attribution':_attribution(lines, combos),
                'scenarios':run_scenarios(task, lines, weights, constraints), 'local':True}
    solver=_verify_milp(lines, feasible, weights, budget, limit)
    ranked=sorted(feasible, key=lambda x:x[1], reverse=True)
    return {'method':'MILP', 'solver':solver['solver'], 'recommended':True, 'feasible':True,
            'ranked':[{'rank':i+1,'score':round(x[1],6),'cost':round(x[2],6),
                       'actions':[dict(o) for o in x[4]],'resources':x[3]} for i,x in enumerate(ranked[:3])],
            'intervals':_intervals(lines, feasible), 'attribution':_attribution(lines, combos),
            'scenarios':run_scenarios(task, lines, weights, constraints), 'local':False,
            'reasons':[]}

def _intervals(lines, feasible):
    out=[]
    for i,line in enumerate(lines):
        vals=[_number(x[4][i].get('quantity'), '数量') for x in feasible]
        out.append({'objectId':line.get('objectId'), 'min':min(vals), 'max':max(vals), 'unit':line.get('unit')})
    return out

def _attribution(lines, combos):
    return [{'objectId':line.get('objectId'), 'drivers':[
        {'field':'cost','effect':'约束成本'}, {'field':'risk','effect':'风险权重'},
        {'field':'benefit','effect':'收益权重'}]} for line in lines]

def _verify_milp(lines, feasible, weights, budget, limits):
    """Run the constrained binary model used as the deterministic optimum check."""
    try:
        import numpy as np
        from scipy.optimize import milp, LinearConstraint, Bounds
    except ImportError:
        raise ApiError(503,'DECISION_DEPENDENCY_MISSING','决策求解器未安装，请安装 api/requirements-decision.txt。') from None
    options=[o for line in lines for o in line['options']]
    offsets=[];pos=0
    for line in lines: offsets.append((pos,pos+len(line['options'])));pos+=len(line['options'])
    score=np.array([-_line_score(o,weights) for o in options],dtype=float)
    rows=[];lower=[];upper=[]
    for lo,hi in offsets:
        row=np.zeros(len(options));row[lo:hi]=1;rows.append(row);lower.append(1);upper.append(1)
    row=np.array([_number(o['cost'],'成本') for o in options]);rows.append(row);lower.append(-np.inf);upper.append(budget)
    for key,limit in (limits or {}).items():
        row=np.array([_number((o.get('resources') or {}).get(key,0),key) for o in options]);rows.append(row);lower.append(-np.inf);upper.append(_number(limit,key))
    result=milp(score,integrality=np.ones(len(options)),bounds=Bounds(0,1),constraints=LinearConstraint(np.array(rows),np.array(lower),np.array(upper)),options={'presolve':True})
    require(result.success,'决策模型无可行整数解。','DECISION_INFEASIBLE')
    return {'solver':'HiGHS','objective':round(float(-result.fun),6)}

def run_scenarios(task, lines, weights, constraints):
    rows=[]
    for scenario in (task.get('params', {}).get('scenarios') or []):
        c=dict(constraints)
        c.update({k:v for k,v in scenario.items() if k in ('budget','limits')})
        scenario_lines=[]
        max_shift=c.get('maxShift')
        if scenario.get('delay') is not None:
            max_shift=max(0, int(max_shift or 0)-int(scenario['delay']))
        minimum=scenario.get('minimum') or {}
        for line in lines:
            options=line['options']
            if max_shift is not None:
                options=[o for o in options if int(o.get('shift',0))<=max_shift]
            if line.get('objectId') in minimum:
                options=[o for o in options if _number(o.get('quantity'), '数量')>=_number(minimum[line['objectId']], '最低数量')]
            scenario_lines.append({**line,'options':options})
        result=solve({'params':{'model':{'weights':weights},'lines':scenario_lines},'constraints':c}) if all(x['options'] for x in scenario_lines) else degraded(task,['情景筛选后没有可选动作。'])
        rows.append({'name':scenario.get('name','情景'), 'infeasible':not result.get('recommended'),
                     'intervals':result.get('intervals',[]), 'reasons':result.get('infeasible_reasons') or result.get('reasons',[])})
    return rows

def degraded(task, reasons):
    return {'method':'DEGRADED','recommended':False,'feasible':None,'ranked':[], 'intervals':[],
            'scenarios':[], 'attribution':[], 'local':True,'degraded':True,'reasons':reasons}
