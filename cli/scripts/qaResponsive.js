const fs = require('fs');
const path = require('path');
const http = require('http');
const { spawn, spawnSync } = require('child_process');

function runBrowserAsync(browser, args, timeoutMs = 20000) {
	return new Promise((resolve) => {
		const child = spawn(browser, args, { stdio: 'ignore' });
		const timer = setTimeout(() => {
			try {
				child.kill();
			} catch (_) {}
			resolve(1);
		}, timeoutMs);
		child.on('close', (code) => {
			clearTimeout(timer);
			resolve(code ?? 0);
		});
		child.on('error', () => {
			clearTimeout(timer);
			resolve(1);
		});
	});
}

const MIME_TYPES = {
	'.html': 'text/html; charset=utf-8',
	'.css': 'text/css; charset=utf-8',
	'.js': 'application/javascript; charset=utf-8',
	'.json': 'application/json; charset=utf-8',
	'.png': 'image/png',
	'.jpg': 'image/jpeg',
	'.jpeg': 'image/jpeg',
	'.svg': 'image/svg+xml',
	'.webp': 'image/webp',
	'.woff': 'font/woff',
	'.woff2': 'font/woff2',
	'.ttf': 'font/ttf',
};

const DEFAULT_VIEWPORTS = [
	{ width: 375, height: 812, label: 'Mobile (375px)' },
	{ width: 768, height: 1024, label: 'Tablet (768px)' },
	{ width: 1024, height: 768, label: 'Laptop (1024px)' },
	{ width: 1920, height: 1080, label: 'Desktop (1920px)' },
];

function findBrowser() {
	const candidates = [
		'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
		'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
		'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
		'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
		'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
		'/usr/bin/google-chrome',
		'/usr/bin/chromium',
	];
	return candidates.find((p) => fs.existsSync(p)) || null;
}

function hasGeminiApiKey() {
	if (process.env.GEMINI_API_KEY || process.env.GEMINI_API_KEYS) return true;
	const envPath = path.resolve(process.cwd(), '.env');
	if (!fs.existsSync(envPath)) return false;
	try {
		const content = fs.readFileSync(envPath, 'utf-8');
		return /^\s*GEMINI_API_KEYS?\s*=\s*["']?[^"'\r\n]+["']?/m.test(content);
	} catch (e) {
		return false;
	}
}

function parseArgs(argv) {
	const opts = {
		page: 'index.html',
		selector: '',
		widths: null,
		ai: false,
	};
	for (const arg of argv) {
		if (arg.startsWith('--page=')) opts.page = arg.slice(7).replace(/^\/+/, '');
		else if (arg.startsWith('--selector=')) opts.selector = arg.slice(11).trim();
		else if (arg.startsWith('--widths=')) {
			opts.widths = arg
				.slice(9)
				.split(',')
				.map((n) => parseInt(n.trim(), 10))
				.filter((n) => n > 0);
		} else if (arg === '--ai') opts.ai = true;
	}
	if (!opts.page.endsWith('.html')) opts.page += '.html';
	return opts;
}

function buildInjectedHeadScript() {
	return `<script>
window.__QA_ERRORS__ = [];
window.addEventListener('error', function(e) {
	window.__QA_ERRORS__.push(e.message || String(e));
});
const __origErr = console.error;
console.error = function() {
	try {
		window.__QA_ERRORS__.push(Array.from(arguments).map(String).join(' '));
	} catch (_) {}
	return __origErr.apply(console, arguments);
};
</script>`;
}

function buildInjectedBodyScript(selector, vw) {
	const safeSelector = JSON.stringify(selector || '');
	return `<script>
(function() {
	function describeEl(el) {
		if (!el || !el.tagName) return 'unknown';
		const tag = el.tagName.toLowerCase();
		const id = el.id ? '#' + el.id : '';
		const cls = typeof el.className === 'string' && el.className.trim()
			? '.' + el.className.trim().split(/\\s+/).slice(0, 3).join('.')
			: '';
		return tag + id + cls;
	}

	function runQaMeasure() {
		const sel = ${safeSelector};
		const root = sel ? document.querySelector(sel) : document.body;
		const selectorFound = Boolean(root);

		document.querySelectorAll('img.lozad[data-src], video.lozad[data-src]').forEach(function(media) {
			if (media.dataset.src && !media.getAttribute('src')) {
				media.setAttribute('src', media.dataset.src);
			}
		});

		if (sel && root && root !== document.body) {
			root.scrollIntoView({ behavior: 'instant', block: 'start' });
		}

		const docScrollWidth = document.documentElement.scrollWidth;
		const docClientWidth = document.documentElement.clientWidth || ${vw};
		const hasOverflowX = docScrollWidth > docClientWidth + 1;

		const scope = root || document.body;
		const scopeRect = scope.getBoundingClientRect();
		const overflowingElements = [];
		const offCenterElements = [];
		const collapsedElements = [];

		const allNodes = scope.querySelectorAll('*');
		allNodes.forEach(function(node) {
			const style = window.getComputedStyle(node);
			if (style.display === 'none' || style.visibility === 'hidden' || parseFloat(style.opacity) === 0) return;
			const r = node.getBoundingClientRect();
			if (r.width === 0 && r.height === 0) return;

			if (r.right > docClientWidth + 2 || r.left < -2) {
				if (overflowingElements.length < 6) {
					overflowingElements.push({
						el: describeEl(node),
						left: Math.round(r.left),
						right: Math.round(r.right),
						width: Math.round(r.width),
					});
				}
			}
		});

		const centerCandidates = scope.querySelectorAll('.container, .block-header, .swiper, [class*="block-"]');
		centerCandidates.forEach(function(node) {
			const style = window.getComputedStyle(node);
			if (style.display === 'none' || style.visibility === 'hidden') return;
			const r = node.getBoundingClientRect();
			if (r.width < docClientWidth * 0.4) return;
			const parentRect = (node.parentElement || document.body).getBoundingClientRect();
			const nodeCenter = r.left + r.width / 2;
			const refCenter = parentRect.width >= docClientWidth * 0.8 ? docClientWidth / 2 : parentRect.left + parentRect.width / 2;
			const delta = Math.round(nodeCenter - refCenter);
			if (Math.abs(delta) >= 6 && Math.abs(delta) <= 120) {
				if (offCenterElements.length < 5) {
					offCenterElements.push({
						el: describeEl(node),
						offsetPx: delta,
						width: Math.round(r.width),
					});
				}
			}
		});

		const mediaCandidates = scope.querySelectorAll('.swiper, .img-ratio');
		mediaCandidates.forEach(function(node) {
			const style = window.getComputedStyle(node);
			if (style.display === 'none' || style.visibility === 'hidden') return;
			const r = node.getBoundingClientRect();
			if (r.height < 2 || r.width < 2) {
				if (collapsedElements.length < 5) {
					collapsedElements.push({
						el: describeEl(node),
						width: Math.round(r.width),
						height: Math.round(r.height),
					});
				}
			}
		});

		const payload = {
			viewport: ${vw},
			selector: sel || 'body',
			selectorFound: selectorFound,
			docScrollWidth: docScrollWidth,
			docClientWidth: docClientWidth,
			hasOverflowX: hasOverflowX,
			sectionRect: {
				top: Math.round(scopeRect.top),
				width: Math.round(scopeRect.width),
				height: Math.round(scopeRect.height),
			},
			overflowingElements: overflowingElements,
			offCenterElements: offCenterElements,
			collapsedElements: collapsedElements,
			consoleErrors: (window.__QA_ERRORS__ || []).slice(0, 5),
		};

		try {
			if (navigator.sendBeacon) {
				navigator.sendBeacon('/__qa_report?w=${vw}', JSON.stringify(payload));
			} else {
				fetch('/__qa_report?w=${vw}', {
					method: 'POST',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify(payload),
					keepalive: true,
				});
			}
		} catch (_) {}
	}

	if (document.readyState === 'complete') {
		runQaMeasure();
	} else {
		window.addEventListener('load', runQaMeasure);
	}
})();
</script>`;
}

function startQaServer(distDir, selector) {
	const reports = new Map();
	return new Promise((resolve) => {
		const server = http.createServer((req, res) => {
			const parsed = new URL(req.url || '/', 'http://127.0.0.1');
			if (req.method === 'POST' && parsed.pathname === '/__qa_report') {
				let body = '';
				req.on('data', (chunk) => (body += chunk));
				req.on('end', () => {
					try {
						const data = JSON.parse(body);
						reports.set(Number(parsed.searchParams.get('w') || data.viewport), data);
					} catch (_) {}
					res.writeHead(200, { 'Content-Type': 'application/json' });
					res.end('{"ok":true}');
				});
				return;
			}

			const cleanPath = parsed.pathname === '/' ? 'index.html' : parsed.pathname.replace(/^\/+/, '');
			let filePath = path.join(distDir, cleanPath);
			if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
				filePath = path.join(filePath, 'index.html');
			}
			if (!fs.existsSync(filePath)) {
				res.writeHead(404);
				res.end('Not found');
				return;
			}

			const ext = path.extname(filePath).toLowerCase();
			if (ext === '.html' && parsed.searchParams.get('__qa') === '1') {
				const vw = parseInt(parsed.searchParams.get('w') || '1920', 10);
				let html = fs.readFileSync(filePath, 'utf8');
				html = html.replace(/<head[^>]*>/i, (m) => `${m}\n${buildInjectedHeadScript()}`);
				if (/<\/body>/i.test(html)) {
					html = html.replace(/<\/body>/i, `${buildInjectedBodyScript(selector, vw)}\n</body>`);
				} else {
					html += buildInjectedBodyScript(selector, vw);
				}
				res.writeHead(200, { 'Content-Type': MIME_TYPES['.html'] });
				res.end(html);
				return;
			}

			res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
			fs.createReadStream(filePath).pipe(res);
		});

		server.listen(0, '127.0.0.1', () => {
			const { port } = server.address();
			resolve({ server, baseUrl: `http://127.0.0.1:${port}`, reports });
		});
	});
}

function buildMarkdownReport(opts, results, outDir) {
	const lines = [
		'# Responsive QA Report',
		`- **Page**: \`${opts.page}\``,
		`- **Selector**: \`${opts.selector || 'body'}\``,
		`- **Generated**: ${new Date().toISOString()}`,
		'',
		'| Viewport | Status | Overflow-X | Off-Center | Collapsed | Console Errors | Screenshot |',
		'| :--- | :---: | :---: | :---: | :---: | :---: | :--- |',
	];

	let issueCount = 0;
	for (const r of results) {
		const m = r.metrics || {};
		const hasIssue =
			!r.shotOk ||
			m.selectorFound === false ||
			m.hasOverflowX ||
			(m.offCenterElements && m.offCenterElements.length > 0) ||
			(m.collapsedElements && m.collapsedElements.length > 0) ||
			(m.consoleErrors && m.consoleErrors.length > 0);
		if (hasIssue) issueCount++;

		const status = hasIssue ? '⚠️ Check' : '✅ Pass';
		const overflowText = m.hasOverflowX ? `${m.docScrollWidth}px (> ${m.docClientWidth}px)` : 'None';
		const offCenterCount = m.offCenterElements ? m.offCenterElements.length : 0;
		const collapsedCount = m.collapsedElements ? m.collapsedElements.length : 0;
		const errCount = m.consoleErrors ? m.consoleErrors.length : 0;
		lines.push(
			`| **${r.width}x${r.height}** | ${status} | ${overflowText} | ${offCenterCount} | ${collapsedCount} | ${errCount} | \`.cache/qa/view-${r.width}.png\` |`
		);
	}

	lines.push('', '## Detailed Findings');
	if (issueCount === 0) {
		lines.push('- ✅ All viewports passed without horizontal overflow, center misalignment, collapsed media, or console errors.');
	} else {
		for (const r of results) {
			const m = r.metrics || {};
			const details = [];
			if (m.selectorFound === false) {
				details.push(`Selector \`${opts.selector}\` not found in DOM.`);
			}
			if (m.hasOverflowX) {
				const els = (m.overflowingElements || []).map((e) => `\`${e.el}\` (L:${e.left}, R:${e.right})`).join(', ');
				details.push(`Horizontal overflow (${m.docScrollWidth}px > ${m.docClientWidth}px)${els ? `: ${els}` : ''}`);
			}
			if (m.offCenterElements && m.offCenterElements.length > 0) {
				const els = m.offCenterElements.map((e) => `\`${e.el}\` (offset ${e.offsetPx > 0 ? '+' : ''}${e.offsetPx}px)`).join(', ');
				details.push(`Off-center blocks: ${els}`);
			}
			if (m.collapsedElements && m.collapsedElements.length > 0) {
				const els = m.collapsedElements.map((e) => `\`${e.el}\` (${e.width}x${e.height})`).join(', ');
				details.push(`Collapsed media/slider: ${els}`);
			}
			if (m.consoleErrors && m.consoleErrors.length > 0) {
				details.push(`Console errors: ${m.consoleErrors.join(' | ')}`);
			}
			if (details.length > 0) {
				lines.push(`### ${r.width}px (${r.label})`);
				details.forEach((d) => lines.push(`- ${d}`));
			}
		}
	}

	const reportMdPath = path.join(outDir, 'report.md');
	fs.writeFileSync(reportMdPath, lines.join('\n') + '\n', 'utf8');
	return { reportMdPath, issueCount };
}

async function main() {
	const opts = parseArgs(process.argv.slice(2));
	const distDir = path.resolve(process.cwd(), 'dist');
	if (!fs.existsSync(distDir) || !fs.existsSync(path.join(distDir, opts.page))) {
		console.error(`❌ Missing dist/${opts.page}. Run \`npm run build\` first.`);
		process.exit(1);
	}

	const browser = findBrowser();
	if (!browser) {
		console.error('❌ Chrome/Edge not found for headless responsive QA.');
		process.exit(1);
	}

	const outDir = path.resolve(process.cwd(), '.cache/qa');
	fs.mkdirSync(outDir, { recursive: true });

	const viewports = opts.widths
		? opts.widths.map((w) => ({
				width: w,
				height: w < 768 ? 812 : w < 1200 ? 1024 : 1080,
				label: `Custom (${w}px)`,
		  }))
		: DEFAULT_VIEWPORTS;

	const { server, baseUrl, reports } = await startQaServer(distDir, opts.selector);
	const results = [];

	try {
		for (const vp of viewports) {
			const shotPath = path.join(outDir, `view-${vp.width}.png`);
			if (fs.existsSync(shotPath)) fs.unlinkSync(shotPath);
			const targetUrl = `${baseUrl}/${opts.page}?__qa=1&w=${vp.width}`;
			console.log(`📐 [QA ${vp.width}x${vp.height}] Inspecting ${opts.page}${opts.selector ? ` (${opts.selector})` : ''}...`);
			const shotCode = await runBrowserAsync(browser, [
				'--headless=new',
				'--disable-gpu',
				'--hide-scrollbars',
				'--no-sandbox',
				`--window-size=${vp.width},${vp.height}`,
				`--screenshot=${shotPath}`,
				targetUrl,
			]);
			results.push({
				...vp,
				shotOk: shotCode === 0 && fs.existsSync(shotPath),
				screenshot: `.cache/qa/view-${vp.width}.png`,
				metrics: reports.get(vp.width) || null,
			});
		}
	} finally {
		server.close();
	}

	fs.writeFileSync(path.join(outDir, 'report.json'), JSON.stringify({ opts, results }, null, '\t'), 'utf8');
	const { reportMdPath, issueCount } = buildMarkdownReport(opts, results, outDir);

	if ((opts.ai || issueCount > 0) && hasGeminiApiKey()) {
		const targetResult = results.find((r) => r.shotOk) || results[0];
		if (targetResult && targetResult.shotOk) {
			const shotFull = path.resolve(process.cwd(), targetResult.screenshot);
			spawnSync('node', ['cli/scripts/geminiHelper.js', '--diff', shotFull], { stdio: 'inherit' });
			const aiNotePath = path.resolve(process.cwd(), 'diff/ai-diff-notes.md');
			if (fs.existsSync(aiNotePath)) {
				const aiNotes = fs.readFileSync(aiNotePath, 'utf8');
				fs.appendFileSync(reportMdPath, `\n## Gemini AI Responsive Notes (${targetResult.width}px)\n\n${aiNotes}\n`, 'utf8');
			}
		}
	}

	console.log(`✅ Responsive QA completed (${results.length} viewports, ${issueCount} viewport(s) flagged) -> .cache/qa/report.md`);
}

main();
