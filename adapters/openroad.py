"""Routing Lab: run OpenROAD on a supported checkout and save a reproducible routing record."""
import sys, re, json, hashlib, subprocess as sp, shutil, datetime, shlex, runpy
from pathlib import Path
req=json.loads(sys.stdin.buffer.read().decode('utf8'))
root=Path(req['base'])
repo=Path(req['folder'])
cfg=req['cfg']
exe=Path(cfg['run'])
if not exe.is_absolute():exe=repo/exe
runs=root/'runs'
runs.mkdir(parents=True,exist_ok=True)
cases=json.loads(Path(__file__).with_name('cases.json').read_text())
parse=runpy.run_path(str(Path(__file__).with_name('runner.py')))['parse']
def save(path, obj):
    tmp=path.with_suffix('.tmp')
    tmp.write_text(json.dumps(obj,ensure_ascii=False,separators=(',',':')))
    tmp.replace(path)
def sha(p):
    with p.open('rb') as f:
        h=hashlib.sha256()
        for chunk in iter(lambda:f.read(1024*512),b''):h.update(chunk)
        return h.hexdigest()
def run_step(label,cmd,wd,log):
    print('>> '+label,flush=True)
    with log.open('w') as stream:
        with sp.Popen(cmd,cwd=wd,stdout=sp.PIPE,stderr=sp.STDOUT,text=True,errors='replace') as p:
            for line in p.stdout:
                stream.write(line);stream.flush()
                if line.strip(): print(line.rstrip(),flush=True)
            if p.wait(): raise RuntimeError(label+' failed: '+str(log))
def geometry(d):
    geo=parse(d/'routed.def',1000,d/'routing.guide')
    geo['nets']={k:n for k,n in geo['nets'].items() if n['s'] or n['v']}
    save(d/'layout.json',geo)
    return geo

def metrics(d):
    log=(d/'dr.log').read_text()
    def metric(label):
        vals=re.findall(label+r'\s*([0-9.]+)',log)
        if not vals:return None
        return float(vals[-1].rstrip('.'))
    g=geometry(d)
    vals=g['nets'].values()
    return dict(length=metric('Total wire length ='),vias=metric('Total number of vias ='),violations=metric('LAB_DRC='),seconds=metric(r'DRT-0501\] Runtime:'),bends=sum(len(x['b']) for x in vals),nets=len(vals),segments=sum(len(x['s']) for x in vals),via_shapes=sum(len(x['v']) for x in vals))
def run(key):
    c=cases[key]
    name=datetime.datetime.now().strftime('%Y%m%d-%H%M%S-%f')+'-'+key
    d=runs/name
    d.mkdir()
    print('RUN '+name,flush=True)
    source=repo/cfg['source']
    shutil.copy2(source,d/source.name)
    for i,cmd in enumerate(cfg['build'].splitlines()):
        if cmd.strip():run_step('Build',shlex.split(cmd),repo,d/('build-%d.log'%i))
    inputs=c['lef']+[c['def']]
    if any(x in str(repo) for x in '{}\n\r'):raise ValueError('Unsupported characters in repository path')
    base='set_thread_count 1\n'+''.join('read_lef {'+str(repo/f)+'}\n' for f in c['lef'])+'read_def {'+str(repo/c['def'])+'}\n'
    layers=c['layers']

    settings=f'set_routing_layers -signal {layers} -clock {layers}\n'
    if 'guide' not in c:
        adjustment=0.30
        gr=base+settings+f'set_global_routing_layer_adjustment {layers} {adjustment}\nglobal_route -congestion_iterations 50 -verbose\nwrite_guides routing.guide\nwrite_db gr.odb\n'
        (d/'gr.tcl').write_text(gr)
        run_step('GR',[exe,'-no_init','-exit','gr.tcl'],d,d/'gr.log')
    else:
        (d/'routing.guide').write_text((repo/c['guide']).read_text().strip()+'\n')
    dr=base+'read_guides routing.guide\n'+settings+'''detailed_route -droute_end_iter 64 -or_seed 42 -or_k 1 -output_drc drc.rpt -output_guide_coverage guide_coverage.csv -verbose 1
puts "LAB_DRC=[detailed_route_num_drvs]"
write_def routed.def
write_db routed.odb
'''
    (d/'dr.tcl').write_text(dr)
    (d/'view.tcl').write_text('read_db routed.odb\ngui::fit\n')
    run_step('DR',[exe,'-no_init','-exit','dr.tcl'],d,d/'dr.log')
    for file in ['routed.odb','routed.def','routing.guide']:
        if not (d/file).stat().st_size: raise ValueError(file)
    m=metrics(d)
    if m['violations'] is None:raise ValueError('Missing DRC count')
    info=dict(id=name,case=key,created=datetime.datetime.now().isoformat(timespec='seconds'),label='OpenROAD',layers=layers,seed=42,threads=1,guide=sha(d/'routing.guide'),binary=sha(exe),source=sha(d/source.name),commit=(sp.run(['git','-C',repo,'rev-parse','HEAD'],capture_output=True,text=True).stdout.strip() if shutil.which('git') else ''),inputs={i:sha(repo/i) for i in inputs},**m)
    save(d/'run.json',info)
    print('RESULT',json.dumps(m),flush=True)
if __name__=='__main__':
    run(req['key'])
