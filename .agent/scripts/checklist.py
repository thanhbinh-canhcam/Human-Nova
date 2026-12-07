#!/usr/bin/env python3
"""
Master Checklist Runner - Suocer-Pug
====================================
Runs UI rule linting and build verification for the Suocer-Pug codebase.
"""

import sys
import subprocess
from pathlib import Path

def main():
	project_path = Path(sys.argv[1] if len(sys.argv) > 1 else ".").resolve()
	linter_script = project_path / ".agent" / "scripts" / "lint_ui_rules.py"

	print("=== SUOCER-PUG CHECKLIST ===")
	if linter_script.exists():
		res = subprocess.run([sys.executable, str(linter_script)], cwd=str(project_path))
		if res.returncode != 0:
			print("❌ UI Rule Linter failed.")
			sys.exit(res.returncode)

	js_dir = project_path / "src" / "js"
	if js_dir.exists():
		for js_file in js_dir.rglob("*.js"):
			chk = subprocess.run(["node", "--check", str(js_file)], capture_output=True, text=True)
			if chk.returncode != 0:
				print(f"❌ JS Syntax Error in {js_file.relative_to(project_path)}:\n{chk.stderr}")
				sys.exit(chk.returncode)

	print("✅ All Suocer-Pug checks passed!")
	sys.exit(0)

if __name__ == "__main__":
	main()
