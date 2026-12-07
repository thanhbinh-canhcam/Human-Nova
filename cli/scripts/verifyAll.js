const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const IMAGE_WARN_BYTES = 300 * 1024;
const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.svg']);

function collectHeavyImages(dir, results = []) {
	if (!fs.existsSync(dir)) return results;
	for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
		const fullPath = path.join(dir, entry.name);
		if (entry.isDirectory()) {
			collectHeavyImages(fullPath, results);
		} else if (entry.isFile() && IMAGE_EXTS.has(path.extname(entry.name).toLowerCase())) {
			const size = fs.statSync(fullPath).size;
			if (size > IMAGE_WARN_BYTES) {
				results.push({ file: path.relative(process.cwd(), fullPath).replace(/\\/g, '/'), kb: Math.round(size / 1024) });
			}
		}
	}
	return results;
}

function collectJsFiles(dir, results = []) {
	if (!fs.existsSync(dir)) return results;
	for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
		const fullPath = path.join(dir, entry.name);
		if (entry.isDirectory()) {
			collectJsFiles(fullPath, results);
		} else if (entry.isFile() && entry.name.endsWith('.js')) {
			results.push(fullPath);
		}
	}
	return results;
}

function runStep(label, cmd, args) {
	const start = Date.now();
	const res = spawnSync(cmd, args, { stdio: 'inherit', shell: false });
	const durationMs = Date.now() - start;
	return {
		step: label,
		passed: res.status === 0,
		exitCode: res.status ?? 1,
		durationMs,
	};
}

function main() {
	const results = [];

	console.log('\n[1/3] Running UI Rule Linter (lint_ui_rules.py)...');
	results.push(runStep('lint:ui', 'python', ['.agent/scripts/lint_ui_rules.py']));

	console.log('\n[2/3] Running JS Syntax Check (node --check on src/js & cli/scripts)...');
	const jsFiles = [
		...collectJsFiles(path.resolve(process.cwd(), 'src/js')),
		...collectJsFiles(path.resolve(process.cwd(), 'cli/scripts')),
	];
	let jsOk = true;
	let jsFailedFile = null;
	const jsStart = Date.now();
	for (const file of jsFiles) {
		const check = spawnSync('node', ['--check', file], { stdio: 'pipe' });
		if (check.status !== 0) {
			jsOk = false;
			jsFailedFile = path.relative(process.cwd(), file);
			console.error(`❌ Syntax error in ${jsFailedFile}:\n${check.stderr.toString()}`);
			break;
		}
	}
	if (jsOk) console.log(`✅ Checked ${jsFiles.length} JS files cleanly.`);
	results.push({
		step: 'js:syntax',
		passed: jsOk,
		exitCode: jsOk ? 0 : 1,
		checkedFiles: jsFiles.length,
		failedFile: jsFailedFile,
		durationMs: Date.now() - jsStart,
	});

	console.log('\n[3/3] Running Production Build (esbuild.js build)...');
	results.push(runStep('build', 'node', ['esbuild.js', 'build']));

	const allPassed = results.every((r) => r.passed);
	try {
		const { run: refreshContextIndex } = require('./contextIndex.js');
		refreshContextIndex(['--all']);
	} catch {
		// Non-fatal index refresh
	}
	// Non-blocking BE drift & HANDOVER.md size checks
	if (fs.existsSync(path.resolve(process.cwd(), '../BE'))) {
		try {
			const { runDiff } = require('./syncBeFtp.js');
			console.log('\n[BE] Checking FE ↔ BE template parity...');
			runDiff('');
		} catch {
			// Non-fatal BE check
		}
	}
	const handoverPath = path.resolve(process.cwd(), 'HANDOVER.md');
	if (fs.existsSync(handoverPath)) {
		const lineCount = fs.readFileSync(handoverPath, 'utf8').split(/\r?\n/).length;
		if (lineCount > 60) {
			console.log(`⚠️ HANDOVER.md has ${lineCount} lines (> 60). Keep it concise or run npm run handover:stub.`);
		}
	}
	const heavyImages = collectHeavyImages(path.resolve(process.cwd(), 'src/assets/img'));
	if (heavyImages.length > 0) {
		const preview = heavyImages.slice(0, 5).map((i) => `${i.file} (${i.kb} KB)`).join(', ');
		const more = heavyImages.length > 5 ? ` (+${heavyImages.length - 5} more)` : '';
		console.log(`⚠️ Heavy images > 300 KB: ${preview}${more}. Run "npm run compress:img" to optimize.`);
	}
	try {
		const outDir = path.resolve(process.cwd(), '.cache/verify');
		fs.mkdirSync(outDir, { recursive: true });
		fs.writeFileSync(
			path.join(outDir, 'last-run.json'),
			JSON.stringify(
				{
					timestamp: new Date().toISOString(),
					passed: allPassed,
					steps: results,
				},
				null,
				'\t'
			),
			'utf8'
		);
	} catch (e) {
		// Non-fatal cache write error
	}

	console.log(allPassed ? '\n✅ VERIFY PASSED (saved to .cache/verify/last-run.json)' : '\n❌ VERIFY FAILED');
	process.exit(allPassed ? 0 : 1);
}

main();
