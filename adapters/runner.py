"""Routing Lab project adapter. Input is a JSON request on stdin; no command shell."""
from pathlib import Path
from collections import defaultdict
import csv, hashlib, json, os, re, shlex, shutil, subprocess, sys, time, datetime, math

def write(f, obj):
    tmp=f.with_suffix('.tmp')
    tmp.write_text(json.dumps(obj,ensure_ascii=False,separators=(',',':')),encoding='utf8')
    tmp.replace(f)

def digest(p):
    if not p.is_file():return ''
    h=hashlib.sha256()
    with p.open('rb') as f:
        for b in iter(lambda:f.read(1024*512),b''):h.update(b)
    return h.hexdigest()

def net():
    return {'s':[], 'v':[], 'g':[], 'b':[]}

def guide_text(t, nets):
    key=''
    for line in t.splitlines():
        fields=line.strip().split()
        if not fields or fields[0].startswith('#'):continue
        if len(fields)==1 and fields[0] not in ('(',')'):key=fields[0]
        elif key and len(fields)==5:
            nets[key]['g'].append([fields[-1],*map(int,fields[:4])])

def parse_def(t,nets):
    unit=re.search(r'\bUNITS\s+DISTANCE\s+MICRONS\s+(\d+)',t,re.I)
    if not unit:raise ValueError("Missing DEF units")
    die=re.search(r'\bDIEAREA\b([^;]+);',t,re.I)
    nums=lambda s:list(map(int,re.findall(r'-?\d+',s)))
    area=nums(die[1]) if die else []
    block=re.search(r'\bBLOCKAGES\s+\d+\s*;(.*?)\bEND\s+BLOCKAGES\b',t,re.S|re.I)
    obs=[]
    if block:
        for layer,body in re.findall(r'-\s*LAYER\s+(\S+)([^;]*);',block[1],re.S|re.I):
            for rect in re.findall(r'\bRECT\s*(\([^()]*\)\s*\([^()]*\))',body,re.I):
                obs.append([layer,*nums(rect)])
    section=re.search(r'\bNETS\s+\d+\s*;(.*?)\bEND\s+NETS\b',t,re.S|re.I)
    if not section:raise ValueError("Missing DEF NETS section")
    for name,rec in re.findall(r'-\s+(\S+)\s+([^;]*);',section[1],re.S):
        for branch in re.split(r'(?:\+\s*(?:ROUTED|FIXED|COVER)|\bNEW)\s+',rec,flags=re.I)[1:]:
            layer=branch.split()[0]
            prev=None
            for m in re.finditer(r'\(\s*(-?\d+|\*)\s+(-?\d+|\*)(?:\s+-?\d+)?\s*\)',branch):
                pos=tuple(prev[i] if v=='*' else int(v) for i,v in enumerate(m.groups()))
                if prev and prev!=pos:nets[name]['s'].append([layer,*prev,*pos])
                prev=pos
            if prev:
                a=branch[m.end():].strip().split()
                if a and a[0].upper() not in ('+','RECT','VIRTUAL','MASK','STYLE','TAPER'):
                    nets[name]['v'].append([layer,*prev,a[0]])
    return int(unit[1]),area,obs

def contest_routes(text,nets):
    """ISPD 2008 routing solution / ICCAD 2020 problem B route section."""
    rows=[r.strip() for r in text.splitlines() if r.strip() and not r.lstrip().startswith('#')]
    def edge(name,x,y,l,X,Y,L):
        if min(l,L)<1 or sum((x!=X,y!=Y,l!=L))!=1:
            raise ValueError('Expected an axis-aligned, nonzero grid edge on positive layers')
        if l!=L:
            if abs(l-L)>2048:raise ValueError('Layer span too large')
            for level in range(min(l,L),max(l,L)):
                nets[name]['v'].append(['M'+str(level),x,y,'M'+str(level+1)])
        else:nets[name]['s'].append(['M'+str(l),x,y,X,Y])
    idx=next((i for i,r in enumerate(rows) if r.split()[0]=='NumRoutes'),None)
    if idx is not None:
        count=int(rows[idx].split()[1])
        if len(rows)-idx-1!=count:raise ValueError('ICCAD NumRoutes count mismatch')
        for r in rows[idx+1:]:
            a=r.split()
            if len(a)!=7:raise ValueError('Expected r1 c1 l1 r2 c2 l2 net')
            y,x,l,Y,X,L=map(int,a[:6])
            edge(a[6],x,y,l,X,Y,L)
        return 'ICCAD 2020 B','grid'
    name=None
    for r in rows:
        if r=='!':
            if name is None:raise ValueError('Unexpected !')
            name=None
        elif name is None:
            a=r.split()
            if len(a) not in (2,3) or not a[1].lstrip('-').isdigit():
                raise ValueError('Expected ISPD net name and numeric ID')
            name=a[0]
        else:
            match=re.fullmatch(r'\(\s*(-?\d+)\s*,\s*(-?\d+)\s*,\s*(\d+)\s*\)\s*-\s*\(\s*(-?\d+)\s*,\s*(-?\d+)\s*,\s*(\d+)\s*\)',r)
            if not match:raise ValueError('Invalid ISPD 2008 edge: '+r[:70])
            edge(name,*map(int,match.groups()))
    if name is not None:raise ValueError('Missing ISPD ! terminator')
    return 'ISPD 2008','coord'

def parse(p,units,guide=None,trace=None):
    text=p.read_text(encoding='utf-8-sig')
    nets=defaultdict(net)
    die=[];obs=[];events=[];kind=p.suffix[1:].upper();unit='μm'
    if p.suffix.lower()=='.def':
        units,die,obs=parse_def(text,nets)
        if guide:guide_text(guide.read_text(encoding='utf-8-sig'),nets)
    elif p.suffix.lower()=='.guide':guide_text(text,nets)
    elif p.suffix.lower()=='.json':
        obj=json.loads(text)
        units=obj.get('u',units);die=obj.get('die',[]);obs=obj.get('obs',[]);events=obj.get('trace',[])
        for key,n in obj['nets'].items():
            for k in ('s','v','g'):nets[key][k]=n.get(k,[])
    else:
        kind,unit=contest_routes(text,nets)
        units=1
    if trace:
        events=[list(map(int,row[:2])) for row in csv.reader(trace.read_text(encoding='utf-8-sig').splitlines()) if row]
    def coords(a,n):
        if len(a)!=n or not all(isinstance(x,(int,float)) and math.isfinite(x) and abs(x)<1e14 for x in a):
            raise ValueError("Invalid coordinates")
    if not isinstance(units,(int,float)) or not 1e-9<units<1e11:raise ValueError("Invalid DBU/μm")
    for e in events:coords(e,2)
    for a in obs:coords(a[1:],4)
    bounds=[math.inf,math.inf,-math.inf,-math.inf]
    def include(x,y):
        bounds[0]=min(bounds[0],x);bounds[1]=min(bounds[1],y)
        bounds[2]=max(bounds[2],x);bounds[3]=max(bounds[3],y)
    for n in nets.values():
        ends=defaultdict(list)
        for typ in ('s','g','v'):
            for a in n[typ]:
                if not isinstance(a[0],str):raise ValueError("Invalid layer name")
                if typ=='v':
                    if len(a)==3:a.append('')
                    if len(a)!=4:raise ValueError("Invalid via")
                    coords(a[1:3],2);include(*a[1:3]);continue
                coords(a[1:],4)
                l,x,y,X,Y=a
                include(x,y);include(X,Y)
                if typ=='s':
                    if (X,Y)<(x,y):a[1:]=[X,Y,x,y]
                    if x==X or y==Y:
                        for point in ((l,x,y),(l,X,Y)):ends[point].append(x==X)
            n[typ].sort()
        n['b']=sorted([list(p) for p,dirs in ends.items() if len(dirs)==2 and dirs[0]!=dirs[1]])
    if not math.isfinite(bounds[0]):raise ValueError("No routed geometry or guides found")
    if die:
        coords(die,4)
    else:die=bounds
    return dict(nets=nets,u=units,die=die,obs=obs,trace=events,kind=kind,unit=unit)

def signature(p):
    try:
        stat=p.stat()
        return (stat.st_mtime_ns,stat.st_size,stat.st_ino)
    except FileNotFoundError:return None

def main(req):
    root=Path(req['folder']).resolve()
    base=Path(req['base'])
    c=req['cfg']
    runs=base/'runs'
    build=base/('build-'+c['mode'])
    build.mkdir(exist_ok=True,parents=True)
    name=datetime.datetime.now().strftime('%Y%m%d-%H%M%S-%f')+'-'+req['key']
    here=runs/name
    here.mkdir(parents=True)
    log=(here/'run.log').open('w',encoding='utf8')
    def say(s):
        print(s,flush=True);print(s,file=log,flush=True)
    def resolve(s):
        return root/Path(s)
    fields={'build':str(build),'project':str(root),'input':req['input'],'result':str(here),'stem':Path(req['input']).stem}
    def sub(s):return re.sub(r'\{(build|project|input|result|stem)\}',lambda m:fields[m[1]],s)
    def argv(cmd):
        return [sub(a) for a in shlex.split(cmd,posix=True)]
    def execute(args):
        say('› '+shlex.join(args))
        with subprocess.Popen(args,cwd=root,stdin=subprocess.DEVNULL,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,
             encoding='utf8',errors='replace') as p:
            for line in p.stdout:say(line.rstrip())
            if p.wait():raise ValueError("Program exit status: "+str(p.returncode)+"; check the log")
    if 'importPath' in req:
        picked=Path(req['importPath'])
        dest=here/('routed'+picked.suffix.lower())
        shutil.copyfile(picked,dest)
        data=parse(dest,int(c.get('units',1000)))
        write(here/'layout.json',data)
        record(req,here,data,dest,Path(),Path(),None,None,resolve(req['input']),True)
        log.close()
        return
    source=resolve(c['source'])
    if source.is_file() and source.resolve().is_relative_to(root):shutil.copy2(source,here/('source'+source.suffix))
    write(here/'settings.json',req)
    for line in c['build'].splitlines():
        if line.strip():execute(argv(line))
    run=argv(c['run']+' '+c.get('args',''))
    if not run:raise ValueError("Set the executable in Project settings")
    exe=resolve(run[0])
    if os.name=='nt' and not exe.exists():
        if exe.with_suffix('.exe').exists():exe=exe.with_suffix('.exe')
        elif (exe.parent/'Release'/(exe.name+'.exe')).exists():exe=exe.parent/'Release'/(exe.name+'.exe')
    if not exe.is_file() and str(exe).startswith(str(build)):
        matches=[f for f in build.rglob(exe.name+('.exe' if os.name=='nt' else '')) if f.is_file()]
        if len(matches)==1:exe=matches[0]
    if exe.is_file():run[0]=str(exe)
    target=resolve(sub(c['output'])) if c['output'] else None
    def candidates():
        if target:return {target:signature(target)}
        return {f:signature(f) for subdir in (root,root/'output',root/'results',root/'out',here,build)
                if subdir.is_dir() for f in subdir.iterdir() if f.is_file() and
                (f.suffix.lower() in ('.def','.guide','.route','.sol','.output','.out') or f.name in ('layout.json','routes.json','routed.json'))}
    before=candidates()
    event=root/'trace.csv'
    old_trace=signature(event)
    stamp=time.perf_counter()
    execute(run)
    seconds=round(time.perf_counter()-stamp,4)
    fresh=[p for p,s in candidates().items() if s and before.get(p)!=s]
    if not fresh:raise ValueError("No fresh output. Check the output path.")
    guides=[p for p in fresh if p.suffix.lower()=='.guide']
    choices=[p for p in fresh if p not in guides] or guides
    if len(choices)!=1:raise ValueError("Multiple new results: specify the output path in settings.")
    src=choices[0]; ext=src.suffix.lower()
    saved=here/('routed'+ext)
    if saved.resolve()!=src.resolve():shutil.copy2(src,saved)
    guide=guides[0] if len(guides)==1 and ext=='.def' else None
    if guide and guide.resolve()!=(here/'routing.guide').resolve():shutil.copy2(guide,here/'routing.guide')
    trace=event if event.is_file() and signature(event)!=old_trace else None
    data=parse(saved,int(c['units'] or '1000'),guide,trace)
    write(here/'layout.json',data)
    record(req,here,data,saved,source,exe,seconds,guide,resolve(req['input']))
    say('Completed: '+str(len(data['nets']))+' nets, '+str(seconds)+' s')
    log.close()

def record(req,here,data,saved,source,exe,seconds,guide,input_file,imported=False):
    name=here.name
    vals=data['nets'].values()
    wires=[s for n in vals for s in n['s']]
    length=sum(math.hypot(s[3]-s[1],s[4]-s[2]) for s in wires)/data['u']
    gr=not wires and any(n['g'] for n in vals)
    m=dict(case=req['key'],id=name,created=datetime.datetime.now().isoformat(timespec='seconds'),
        unit=data['unit'],label=(data['kind'] if imported or data['unit']!='μm' else ('Guide' if gr else 'Run')),layers=', '.join(sorted({a[0] for n in vals for a in n['s']+n['g']+n['v']})),
        length=None if gr else round(length,4),vias=None if gr else sum(len(n['v']) for n in vals),
        bends=None if gr else sum(len(n['b']) for n in vals),violations=None,seconds=seconds,nets=len(vals),
        source=digest(source),binary=digest(exe),guide=digest(guide or saved) if gr or guide else '',
        segments=len(wires),file=saved.name,gr=gr,input=req['input'],inputHash=digest(input_file),units=data['u'])
    write(here/'run.json',m)

if __name__=='__main__':
    try:main(json.loads(sys.stdin.buffer.read().decode('utf8')))
    except Exception as e:print('Routing Lab: '+str(e),file=sys.stderr);sys.exit(1)
