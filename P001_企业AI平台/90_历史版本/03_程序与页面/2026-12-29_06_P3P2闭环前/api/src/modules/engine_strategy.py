"""Strategy-engine output projection. It never invents decision values."""
import capability_runtime as runtime
from engine import ApiError

@runtime.governed('STRATEGY.COMPOSE')
def compose(task):
    p=task.get('params') or {}; decision=p.get('decisionResult')
    if not isinstance(decision,dict):
        return {'method':'STRATEGY_COMPOSE','recommended':False,'degraded':True,'reasons':['缺少已完成的决策模型结果。'],'adoption':'reference_only'}
    evidence=list(dict.fromkeys(task.get('evidenceRefs',[])+decision.get('evidenceRefs',[])))
    if decision.get('degraded') or not decision.get('recommended'):
        return {'method':'STRATEGY_COMPOSE','recommended':False,'degraded':True,'reasons':decision.get('reasons') or decision.get('infeasible_reasons') or ['决策结果不可采用。'],'limits':decision.get('intervals',[]),'evidenceRefs':evidence,'adoption':'reference_only'}
    top=decision['ranked'][0]
    return {'method':'STRATEGY_COMPOSE','recommended':True,'degraded':False,'actions':top.get('actions',[]),'limits':decision.get('intervals',[]),'comparison':decision.get('ranked',[]),'evidenceRefs':evidence,'adoption':p.get('mode','formal') if p.get('mode') in ('formal','temporary','co_build') else 'reference_only','cannotWriteBack':p.get('mode')!='formal'}
