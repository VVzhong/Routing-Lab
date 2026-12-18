import json, tempfile, shutil, subprocess, sys, unittest
from pathlib import Path
from adapters.runner import parse

ROOT = Path(__file__).resolve().parents[1]
SAMPLES = ROOT / 'examples' / 'contest'

class Geometry(unittest.TestCase):
    def test_iccad_order_and_via(self):
        g = parse(SAMPLES / 'floorplan.output',1000)
        self.assertEqual(g['unit'],'grid')
        self.assertIn(['M1',2,2,8,2],g['nets']['DATA']['s'])
        self.assertEqual(g['nets']['DATA']['v'],[['M1',8,2,'M2']])

    def test_ispd(self):
        g = parse(SAMPLES / 'channels.route',1000)
        self.assertEqual(g['unit'],'coord')
        self.assertEqual(g['nets']['control']['b'],[['M2',40,10],['M2',40,50]])

    def test_guide(self):
        g = parse(SAMPLES / 'clock.guide',1000)
        self.assertEqual(len(g['nets']['CLK']['g']),3)
        self.assertEqual(g['nets']['CLK']['s'],[])

    def test_malformed(self):
        with tempfile.TemporaryDirectory() as t:
            p = Path(t)/'bad.route'
            for text in ['NumRoutes 2\n1 1 1 1 2 1 a','a 1\n(0,0,1)-(1,1,1)\n!','a 1\n(1,2,2)-(3,2,2)']:
                p.write_text(text)
                with self.assertRaises(ValueError):parse(p,1)

    def test_runner(self):
        with tempfile.TemporaryDirectory() as t:
            p=Path(t)/'space 路径'
            p.mkdir()
            cfg=dict(mode='native',run='"'+Path(sys.executable).as_posix()+'" test.py',source='test.py',
                     args='"{input}"',build='',units='1000',output='out.json')
            req=dict(base=t,folder=str(p),cfg=cfg,key='demo',input='a b')
            def run(code):
                (p/'test.py').write_text(code)
                return subprocess.run([sys.executable,'-I','-X','utf8',str(ROOT/'adapters/runner.py')],
                    input=json.dumps(req).encode(),capture_output=True)
            obj={'u':1000,'nets':{'n':{'s':[['M1',0,0,1000,0],['M1',1000,0,1000,2000]]}}}
            a=run("import sys; assert sys.argv[1]=='a b';open('out.json','w').write("+repr(json.dumps(obj))+")")
            self.assertEqual(a.returncode,0,a.stderr)
            self.assertNotEqual(run('pass').returncode,0)
            self.assertNotEqual(run('raise SystemExit(4)').returncode,0)
            saved=list((Path(t)/'runs').glob('*/run.json'))
            self.assertEqual(len(saved),1)
            self.assertEqual(json.loads(saved[0].read_text())['length'],3)

    @unittest.skipUnless(shutil.which('g++'),'g++ not found')
    def test_change_cost(self):
        with tempfile.TemporaryDirectory() as t:
            p=Path(t)
            cpp=(ROOT/'examples/MazeRouter/Router.cpp').read_text(encoding='utf8')
            for cost,expected in [(6,2),(0,3)]:
                (p/'router.cpp').write_text(cpp.replace('turnCost = 6','turnCost = '+str(cost)),encoding='utf8')
                subprocess.run(['g++','-std=c++17','router.cpp','-o','route'],cwd=t,check=True)
                subprocess.run([str(p/'route')],cwd=t,check=True)
                layout=parse(p/'routed.def',1,trace=p/'trace.csv')
                self.assertEqual(len(layout['nets']['signal_A']['b']),expected)
                self.assertGreater(len(layout['trace']),100)
