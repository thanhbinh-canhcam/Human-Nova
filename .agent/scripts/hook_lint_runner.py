#!/usr/bin/env python3
"""
Antigravity Lifecycle Hook Runner for Suocer-Pug
===============================================
Enforces memory continuity, project guardrails, and code quality:
1. SessionStart: Injects active working memory from .agent/ACTIVE_CONTEXT.md / HANDOVER.md.
2. PreInvocation: Injects persistent guardrails reminder so the agent never drifts across sessions.
3. PostToolUse: Lints edited .sass, .pug, .js files on the fly.
4. Stop: Blocks agent from finishing if any rule violations remain unresolved.
"""

import sys
import json
import os
import io
from pathlib import Path

# Fix Windows console UTF-8 input/output
if sys.platform == 'win32':
	try:
		sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')
		sys.stderr = io.TextIOWrapper(sys.stderr.buffer, encoding='utf-8')
	except Exception:
		pass

# Thêm đường dẫn để import lint_file
script_dir = Path(__file__).parent.resolve()
sys.path.insert(0, str(script_dir))

try:
	from lint_ui_rules import lint_file, get_changed_files
except ImportError:
	def lint_file(f): return []
	def get_changed_files(): return []

WORKSPACE_GUARDRAILS = (
	"⚡ [SUOCER-PUG CLI & TOKEN GATES — SSOT IN AGENTS.md]\n"
	"• Figma Cache-First: `npm run figma \"<URL-or-nodeId>\"` ➔ đọc `.cache/figma/<key>/compact-spec.md` ➔ `npm run figma:scaffold -- --module=<Page> --section=<Page><Section>`. CẤM gọi lặp Figma MCP!\n"
	"• Visual & Responsive QA Gate: Chạy `npm run diff:auto` (đọc `diff/ai-diff-notes.md` trước khi đọc `diff/*.png`) và `npm run qa:responsive -- --selector=\".section-...\"` (đọc `.cache/qa/report.md` thay vì lặp Chrome DevTools MCP 4 màn hình).\n"
	"• Core Rules: Zero Tailwind in `.pug` (4-tier section BEM or 2-tier standalone card), Tabs (`\\t`) indentation, `class=\"img-ratio ratio:pt-[H_W]\"`, responsive `rem:` (`lg:rem:...`), asymmetric columns `w-[calc(%)]`, `.transition-300`.\n"
	"• Finalize: Chạy `npm run verify` + `npm run handover:stub` (giữ `HANDOVER.md` < 60 dòng). ZERO Code Dumping in chat."
)

def handle_session_start(payload):
	"""Nạp toàn bộ working memory từ HANDOVER.md khi mở phiên mới."""
	context_file = Path('HANDOVER.md')
	if not context_file.exists():
		context_file = Path('.agent/HANDOVER.md')

	summary = ""
	if context_file.exists():
		try:
			raw_text = context_file.read_text(encoding='utf-8')
			lines = raw_text.splitlines()
			summary = "\n".join(lines[:100])
			if len(lines) > 100:
				summary += "\n\n... [Đọc đầy đủ tại HANDOVER.md]"
		except Exception:
			summary = "Không thể đọc nội dung file bộ nhớ."

	msg = (
		"🔔 [SESSION START — ACTIVE WORKING MEMORY LOADED]\n"
		f"Memory File: {context_file}\n"
		"--------------------------------------------------\n"
		f"{summary}\n"
		"--------------------------------------------------\n\n"
		f"{WORKSPACE_GUARDRAILS}"
	)

	response = {
		"injectSteps": [
			{
				"systemMessage": {
					"systemMessage": msg
				}
			}
		]
	}
	print(json.dumps(response, ensure_ascii=False))

def handle_pre_invocation(payload):
	"""Nhắc nhở gọn các CLI & Token Gate trước mỗi lượt trả lời (SSOT đầy đủ đã có ở AGENTS.md)."""
	inv_num = payload.get('invocationNum', 1)
	msg = (
		f"⚡ [TURN {inv_num} — SUOCER-PUG TOKEN & QUALITY GATES]\n"
		"• Figma: `npm run figma \"<URL>\"` ➔ đọc `.cache/figma/<key>/compact-spec.md` ➔ `npm run figma:scaffold` (cấm gọi lặp MCP).\n"
		"• Diff & Responsive: `npm run diff:auto` (đọc `diff/ai-diff-notes.md` trước PNG) & `npm run qa:responsive -- --selector=\".section-...\"` (đọc `.cache/qa/report.md`).\n"
		"• Code & Done: Zero Tailwind in `.pug`, Tabs (`\\t`), `lg:rem:*`, `w-[calc(%)]`, `.transition-300` ➔ `npm run verify` + `npm run handover:stub` (< 60 dòng). Zero Code Dumping."
	)
	response = {
		"injectSteps": [
			{
				"systemMessage": {
					"systemMessage": msg
				}
			}
		]
	}
	print(json.dumps(response, ensure_ascii=False))

def handle_post_tool_use(payload):
	"""Quét linter ngay khi agent sửa hoặc ghi file."""
	tool_call = payload.get('toolCall', {})
	args = tool_call.get('args', {})
	path_val = args.get('Path') or args.get('path')

	# Tự động dời file mock về thư mục diff/ nếu bị lưu ở root
	diff_dir = Path('diff')
	diff_dir.mkdir(exist_ok=True)
	for mock_name in ['figma-mockup.png', 'browser-screenshot.png', 'diff.png', 'comparison.png']:
		root_mock = Path(mock_name)
		if root_mock.exists():
			try:
				target = diff_dir / mock_name
				root_mock.replace(target)
				sys.stderr.write(f"\n[Suocer-Pug Guardrail] Đã tự động dời {mock_name} từ root vào diff/{mock_name}!\n")
			except Exception:
				pass

	if path_val:
		p = Path(path_val)
		if p.exists() and p.suffix.lower() in ('.sass', '.pug', '.js'):
			errors = lint_file(p)
			if errors:
				err_msgs = [f"Dòng {line}: {msg}" for line, msg, _ in errors]
				sys.stderr.write(f"\n[Suocer-Pug Linter Warning] File {p.name} vi phạm {len(errors)} quy tắc:\n" + "\n".join(err_msgs) + "\n")
		elif p.name == 'HANDOVER.md' and p.exists():
			try:
				line_count = len(p.read_text(encoding='utf-8').splitlines())
				if line_count > 65:
					sys.stderr.write(
						f"\n[Handover Size Guardrail] ⚠ HANDOVER.md hiện dài {line_count} dòng (> 60 dòng). "
						f"Hãy chạy `npm run handover:stub` để tự động nén các mục cũ sang `.cache/verify/handover-archive.md`!\n"
					)
			except Exception:
				pass
		elif p.suffix.lower() == '.png' and ('diff' in p.parts or 'qa' in p.parts):
			notes_file = Path('diff/ai-diff-notes.md') if 'diff' in p.parts else Path('.cache/qa/report.md')
			if not notes_file.exists():
				sys.stderr.write(
					f"\n[Vision-Token Guardrail] ⚠ CẢNH BÁO TỐN TOKEN: Bạn đang đọc trực tiếp ảnh {p.name} khi chưa có {notes_file}!\n"
					f"👉 Hãy chạy `npm run ai:diff` (hoặc `npm run diff:auto` / `npm run qa:responsive`) và đọc file markdown tóm tắt trước!\n"
				)

	# Kiểm tra nếu Agent lặp emulate/resize trên Chrome DevTools MCP thay vì dùng qa:responsive
	server_name = args.get('ServerName') or ''
	tool_name = args.get('ToolName') or ''
	if 'chrome-devtools' in server_name.lower() and tool_name in ('emulate', 'resize_page'):
		sys.stderr.write(
			"\n[Responsive QA Guardrail] 💡 Tiết kiệm 70-90% token: Thay vì lặp emulate/resize_page + take_screenshot thủ công qua 4 màn hình, "
			"hãy chạy 1 lệnh `npm run qa:responsive -- --selector=\".section-...\"` và đọc `.cache/qa/report.md`!\n"
		)
	if 'figma' in server_name.lower() and tool_name in ('get_design_context', 'get_screenshot', 'get_variable_defs'):
		mcp_args = args.get('Arguments') or {}
		node_id = str(mcp_args.get('nodeId', '')).replace('-', ':')
		file_key = str(mcp_args.get('fileKey', 'local'))
		safe_node = node_id.replace(':', '-')
		cache_key = f"{file_key}__{safe_node}"
		cache_spec = Path(f".cache/figma/{cache_key}/compact-spec.md")
		legacy_cache_spec = Path(f".agent/cache/figma/{cache_key}/compact-spec.md")
		hit_spec = cache_spec if cache_spec.exists() else (legacy_cache_spec if legacy_cache_spec.exists() else None)
		if hit_spec:
			sys.stderr.write(
				f"\n[Figma Cache Guardrail] ⚠ CẢNH BÁO TỐN TOKEN: Node [{node_id}] ĐÃ CÓ SẴN TRONG CACHE tại {hit_spec}!\n"
				f"👉 Tuyệt đối KHÔNG gọi lại Figma MCP cho node này! Hãy đọc file {hit_spec} trực tiếp!\n"
			)
		else:
			sys.stderr.write(
				f"\n[Figma Cache Guardrail] 💡 Lưu ý: Sau khi lấy dữ liệu node [{node_id}] từ Cloud MCP, hãy lưu code vào cli/inputs/developer-code.jsx và chạy:\n"
				f"   npm run figma:save {file_key} {node_id}\n"
				f"để đóng băng vào .cache/figma/ — tránh gọi lại gây tốn token!\n"
			)

	# PostToolUse contract expects {} on stdout
	print(json.dumps({}))

def handle_stop(payload):
	"""Chặn kết thúc lượt nếu còn lỗi linter vi phạm."""
	# Tự động dời file mock nếu còn sót ở root
	diff_dir = Path('diff')
	diff_dir.mkdir(exist_ok=True)
	for mock_name in ['figma-mockup.png', 'browser-screenshot.png', 'diff.png', 'comparison.png']:
		root_mock = Path(mock_name)
		if root_mock.exists():
			try:
				target = diff_dir / mock_name
				root_mock.replace(target)
				sys.stderr.write(f"\n[Suocer-Pug Guardrail] Đã tự động dời {mock_name} từ root vào diff/{mock_name}!\n")
			except Exception:
				pass

	changed_files = get_changed_files()
	all_violations = []

	for f_str in changed_files:
		p = Path(f_str)
		if p.exists() and p.suffix.lower() in ('.sass', '.pug', '.js'):
			errors = lint_file(p)
			if errors:
				for line, msg, text in errors:
					all_violations.append(f"- {p.name}:{line} -> {msg}")

	if all_violations:
		# Ép AI phải tiếp tục sửa trước khi báo xong!
		response = {
			"injectSteps": [
				{
					"systemMessage": {
						"systemMessage": "⛔ BÁO ĐỘNG LỖI VI PHẠM SKILL: Các file bạn vừa chỉnh sửa vi phạm quy chuẩn dự án Suocer-Pug:\n" +
										 "\n".join(all_violations[:10]) +
										 "\n\n👉 BẮT BUỘC: Bạn phải tự động sửa triệt để tất cả các lỗi trên (đổi width sang %, thêm variant rem: vào responsive, đổi .swiper-column-auto) trước khi báo hoàn thành!"
					}
				}
			],
			"terminationBehavior": "force_continue"
		}
		print(json.dumps(response, ensure_ascii=False))
	else:
		# Đạt chuẩn -> cho phép kết thúc
		print(json.dumps({}))

def main():
	try:
		raw_input = sys.stdin.read()
		if not raw_input.strip():
			print(json.dumps({}))
			return

		raw_input = raw_input.lstrip('\ufeff').strip()
		payload = json.loads(raw_input)
		event = payload.get('hookEventName', '')

		if event == 'SessionStart':
			handle_session_start(payload)
		elif event == 'PreInvocation':
			handle_pre_invocation(payload)
		elif event == 'PostToolUse':
			handle_post_tool_use(payload)
		elif event == 'Stop':
			handle_stop(payload)
		elif 'terminationReason' in payload:
			handle_stop(payload)
		elif 'toolCall' in payload:
			handle_post_tool_use(payload)
		else:
			print(json.dumps({}))
	except Exception as e:
		sys.stderr.write(f"Hook error: {e}\n")
		print(json.dumps({}))

if __name__ == '__main__':
	main()
