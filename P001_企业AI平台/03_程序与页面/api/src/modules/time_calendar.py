"""Shared business calendar. All ranges are half open and timestamps are epoch seconds."""
import json, re, calendar
from datetime import datetime, date, timedelta, time
from pathlib import Path
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError
from croniter import croniter
from coordination import require

CFG=json.loads((Path(__file__).resolve().parents[1]/'config/automation.json').read_text('utf-8-sig'))
DAY=timedelta(days=1)
TIMED=set(CFG['triggers'])-{'manual','api','condition','event'}

def zone(t):
    try: return ZoneInfo(t.get('zone') or CFG['timezone'])
    except ZoneInfoNotFoundError: raise ValueError('未知时区') from None

def check(c,rows):
    zone(c)
    require(date.fromisoformat(c['end'])>date.fromisoformat(c['start']) and c['name'].strip(),'请填写日历名称及有效期。')
    require(all(i in range(1,8) for i in c['weekdays']),'请检查工作日。')
    for d,v in c['exceptions'].items():
        require(c['start']<=date.fromisoformat(d).isoformat()<c['end'] and type(v)==bool,'例外日期应在有效期内，值为 true 或 false。')
    for r in rows:
        if r['id']==c['id']:
            require(zone(c)==zone(r) and (c['end']<=r['start'] or c['start']>=r['end']),'同一日历的时区须一致，版本有效期不得重叠。')

def validate(t):
    k=t['kind']
    require(k in CFG['triggers'],'触发类型无效。')
    zone(t)
    if k=='cron':
        require(len(t['cron'].split())==5 and croniter.is_valid(t['cron']),'请填写五段 Cron 表达式。')
        try:croniter(t['cron'],datetime.now(zone(t))).get_next(float)
        except (ValueError,OverflowError):require(False,'此表达式没有可用执行日期。')
    if k in ('interval','once'):
        require(type(t['first'])==int and t['first']>0,'请填写首次时间。')
        datetime.fromtimestamp(t['first'],zone(t))
    if k=='interval':require(type(t['seconds'])==int and t['seconds']>=CFG['tick_seconds'],'间隔不能小于调度巡检周期。')
    if k in ('daily','weekly','workday','monthly'):
        time.fromisoformat(t['at'])
    if k=='weekly':require(t['weekdays'] and all(i in range(1,8) for i in t['weekdays']),'请选择星期。')
    if k=='monthly':require(re.fullmatch(r'-?([1-9]|[12]\d|3[01])w?',t['month_day']),'月日支持 1 至 31、倒数及工作日 w。')
    if k=='workday' or str(t.get('month_day','')).endswith('w') or t.get('work_only'):
        require(t.get('calendar'),'请先选择工作日历。')
    if t.get('window'):
        a,b=t['window'].split('-')
        require(time.fromisoformat(a)!=time.fromisoformat(b),'时间窗口起止不能相同。')
    for d in t.get('exclude',[]): date.fromisoformat(d)
    if k in ('event','condition'):require(t['event'].strip(),'请指定事件名。')
    if k=='condition':require(t['field'].strip() and t['op'] in ('eq','ne','gt','ge','lt','le') and 'value' in t,'条件不完整。')

def lookup(t,d,rows):
    return sorted([c for c in rows if t.get('calendar')==c['id'] and c.get('status','published')=='published' and (not t.get('calendar_version') or t['calendar_version']==c['version']) and c['start']<=d.isoformat()<c['end']],key=lambda c:-c['version'])

def work(c,d):
    return c['exceptions'].get(d.isoformat(),d.isoweekday() in c['weekdays'])

def evaluate(t,stamp,rows,adjust=True):
    z=zone(t)
    dt=datetime.fromtimestamp(stamp,z)
    r=dict(origin=stamp,at=stamp,basis=[])
    for _ in range(CFG['window_days']+1):
        d=dt.date()
        r['at']=int(dt.timestamp())
        if datetime.fromtimestamp(r['at'],z).replace(tzinfo=None)!=dt.replace(tzinfo=None):
            return dict(r,problem='当地时间不存在')
        if t.get('calendar'):
            choices=lookup(t,d,rows)
            if not choices or zone(choices[0])!=z:return dict(r,problem='日历缺失、过期或时区不符')
            c=choices[0]
            r['basis'].append(dict(day=d.isoformat(),calendar=c['id'],version=c['version'],candidates=[x['version'] for x in choices]))
            if len(choices)>1:r['warning']='日历版本重叠，按最高版本计算'
            if (t['kind']=='workday' or t.get('work_only')) and not work(c,d):
                if adjust and t.get('shift'):
                    dt+=DAY
                    continue
                return dict(r,skip='非工作日')
        if d.isoformat() in t.get('exclude',[]):return dict(r,skip='任务排除日')
        if t.get('window'):
            a,b=map(time.fromisoformat,t['window'].split('-'))
            if not (a<=dt.time()<b if a<b else dt.time()>=a or dt.time()<b):
                return dict(r,skip='不在允许时间段')
        return r
    return dict(r,problem='顺延未找到工作日')

def series(t,start,end,rows):
    """Generate nominal slots first, independently resolve target date and calendar version."""
    k=t['kind']
    if k not in TIMED or start>=end:return
    z=zone(t)
    if k=='once':
        if start<=t['first']<end: yield evaluate(t,t['first'],rows)
        return
    if k=='interval':
        s=t['seconds']
        for x in range(t['first']+max(0,(start-t['first']+s-1)//s)*s,end,s):
            yield evaluate(t,x,rows)
        return
    if k=='cron':
        it=croniter(t['cron'],datetime.fromtimestamp(start-1,z))
        while (x:=int(it.get_next(float)))<end:
            yield evaluate(t,x,rows)
        return
    day=datetime.fromtimestamp(start,z).date()
    while day<=datetime.fromtimestamp(end-1,z).date():
        d=day
        day+=DAY
        dt=datetime.combine(d,time.fromisoformat(t['at']),z)
        x=int(dt.timestamp())
        if not start<=x<end:continue
        if k=='weekly' and d.isoweekday() not in t['weekdays']:continue
        if k=='monthly':
            spec=t['month_day']
            n=int(spec.rstrip('w'))
            dates=[d.replace(day=i+1) for i in range(calendar.monthrange(d.year,d.month)[1])]
            if spec.endswith('w'):
                pairs=[(v,lookup(t,v,rows)) for v in dates]
                if not all(c and zone(c[0])==z for v,c in pairs):
                    if d==dates[0 if n>0 else -1]:yield dict(origin=x,at=x,problem='整月工作日历不完整')
                    continue
                dates=[v for v,c in pairs if work(c[0],v)]
            if abs(n)>len(dates) or dates[n-1 if n>0 else n]!=d:continue
        if datetime.fromtimestamp(x,z)!=dt:yield dict(origin=x,at=x,problem='夏令时跳时')
        else:yield evaluate(t,x,rows)
