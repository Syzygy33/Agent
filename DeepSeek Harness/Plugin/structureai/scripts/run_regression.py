import subprocess,sys,os
from datetime import datetime
NL=chr(10)
from pathlib import Path
ROOT=Path(r"D:\Cache\StructureAI")
PY=ROOT/".venv" / "Scripts" / "python.exe"
REPORT=ROOT/"reports" / "regression_report.md"
M={"solver":["tests/test_solver.py","tests/test_benchmarks.py"],"standards":["tests/test_standards.py"],"parsers":["tests/test_parsers.py"],"mcp":["tests/test_mcp_server.py"],"reports":["tests/test_visualization_reports.py"]}
module=sys.argv[1] if len(sys.argv)>1 else "all"
targets=M.get(module,[]) if module!="all" else sum(M.values(),[])
env=os.environ.copy();env["PYTHONPATH"]=str(ROOT/"src")
r=subprocess.run([str(PY),"-m","pytest",*targets,"-q"],cwd=str(ROOT),capture_output=True,text=True,env=env)
out=r.stdout+r.stderr
REPORT.parent.mkdir(parents=True,exist_ok=True);REPORT.write_text(NL.join(["# Regression Report","","module: "+module,"exit: "+str(r.returncode),""])+NL,encoding="utf-8")
print(out[-1500:]);print("REPORT",REPORT)
