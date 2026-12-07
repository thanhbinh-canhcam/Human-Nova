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

function readPngDimensions(filePath) {
	const buf = fs.readFileSync(filePath);
	if (buf.length < 24 || buf.toString('ascii', 12, 16) !== 'IHDR') {
		return { width: 1440, height: 900 };
	}
	return {
		width: buf.readUInt32BE(16),
		height: buf.readUInt32BE(20),
	};
}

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

function startStaticServer(distDir) {
	return new Promise((resolve) => {
		const server = http.createServer((req, res) => {
			const cleanUrl = (req.url || '/').split('?')[0];
			let filePath = path.join(distDir, cleanUrl === '/' ? 'index.html' : cleanUrl);
			if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
				filePath = path.join(filePath, 'index.html');
			}
			if (!fs.existsSync(filePath)) {
				res.writeHead(404);
				res.end('Not found');
				return;
			}
			const ext = path.extname(filePath).toLowerCase();
			res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
			fs.createReadStream(filePath).pipe(res);
		});
		server.listen(0, '127.0.0.1', () => {
			const { port } = server.address();
			resolve({ server, baseUrl: `http://127.0.0.1:${port}` });
		});
	});
}

function parseArgs(argv) {
	const opts = { page: 'index.html', url: null, width: null, height: null };
	for (const arg of argv) {
		if (arg.startsWith('--page=')) opts.page = arg.slice(7).replace(/^\/+/, '');
		else if (arg.startsWith('--url=')) opts.url = arg.slice(6);
		else if (arg.startsWith('--width=')) opts.width = parseInt(arg.slice(8), 10);
		else if (arg.startsWith('--height=')) opts.height = parseInt(arg.slice(9), 10);
	}
	return opts;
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

async function main() {
	const opts = parseArgs(process.argv.slice(2));
	const diffDir = path.resolve(process.cwd(), 'diff');
	const figmaMock = path.join(diffDir, 'figma-mockup.png');
	const browserShot = path.join(diffDir, 'browser-screenshot.png');
	const diffOut = path.join(diffDir, 'diff.png');

	if (!fs.existsSync(figmaMock)) {
		console.error('❌ Missing diff/figma-mockup.png. Run `npm run figma "<URL>"` first.');
		process.exit(1);
	}

	const browser = findBrowser();
	if (!browser) {
		console.error('❌ Chrome/Edge not found. Capture diff/browser-screenshot.png manually and run `npm run diff`.');
		process.exit(1);
	}

	const dims = readPngDimensions(figmaMock);
	const width = opts.width || dims.width;
	const height = opts.height || dims.height;

	let serverObj = null;
	let targetUrl = opts.url;
	if (!targetUrl) {
		const distDir = path.resolve(process.cwd(), 'dist');
		if (!fs.existsSync(distDir)) {
			console.error('❌ Missing dist/. Run `npm run build` first.');
			process.exit(1);
		}
		serverObj = await startStaticServer(distDir);
		targetUrl = `${serverObj.baseUrl}/${opts.page}`;
	}

	try {
		console.log(`📸 Capturing ${targetUrl} (${width}x${height})...`);
		const shotCode = await runBrowserAsync(browser, [
			'--headless=new',
			'--disable-gpu',
			'--hide-scrollbars',
			'--no-sandbox',
			`--window-size=${width},${height}`,
			`--screenshot=${browserShot}`,
			targetUrl,
		]);
		if (shotCode !== 0 || !fs.existsSync(browserShot)) {
			console.error('❌ Headless screenshot failed.');
			process.exit(1);
		}
	} finally {
		if (serverObj) serverObj.server.close();
	}

	const diff = spawnSync(
		'node',
		['cli/scripts/diffImage.js', figmaMock, browserShot, diffOut, '--threshold=0.1'],
		{ stdio: 'inherit' }
	);
	if (hasGeminiApiKey()) {
		spawnSync('node', ['cli/scripts/geminiHelper.js', '--diff'], { stdio: 'inherit' });
	}
	process.exit(diff.status ?? 1);
}

main();
