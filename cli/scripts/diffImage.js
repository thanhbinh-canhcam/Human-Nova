const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

/**
 * Built-in Mapbox Pixelmatch Implementation (ISC License)
 */
function defaultPixelmatch(img1, img2, output, width, height, options = {}) {
	const threshold = options.threshold === undefined ? 0.1 : options.threshold;
	const diffColor = options.diffColor || [255, 0, 0];
	const [r, g, b] = diffColor;

	const maxDelta = 35215 * threshold * threshold;
	let diffCount = 0;

	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			const pos = (y * width + x) * 4;

			const delta = colorDelta(img1, img2, pos, pos);
			if (Math.abs(delta) > maxDelta) {
				diffCount++;
				if (output) {
					output[pos] = r;
					output[pos + 1] = g;
					output[pos + 2] = b;
					output[pos + 3] = 255;
				}
			} else if (output) {
				const val = (img2[pos] + img2[pos + 1] + img2[pos + 2]) / 3;
				output[pos] = Math.round(val * 0.3);
				output[pos + 1] = Math.round(val * 0.3);
				output[pos + 2] = Math.round(val * 0.3);
				output[pos + 3] = Math.round(img2[pos + 3] * 0.7);
			}
		}
	}
	return diffCount;
}

function colorDelta(img1, img2, k, m) {
	let a1 = img1[k + 3] / 255;
	let a2 = img2[m + 3] / 255;

	let r1 = blend(img1[k], a1);
	let g1 = blend(img1[k + 1], a1);
	let b1 = blend(img1[k + 2], a1);

	let r2 = blend(img2[m], a2);
	let g2 = blend(img2[m + 1], a2);
	let b2 = blend(img2[m + 2], a2);

	let y = rgb2y(r1, g1, b1) - rgb2y(r2, g2, b2);
	let i = rgb2i(r1, g1, b1) - rgb2i(r2, g2, b2);
	let q = rgb2q(r1, g1, b1) - rgb2q(r2, g2, b2);

	return 0.5053 * y * y + 0.299 * i * i + 0.1957 * q * q;
}

function rgb2y(r, g, b) {
	return r * 0.29889531 + g * 0.58662247 + b * 0.11448223;
}
function rgb2i(r, g, b) {
	return r * 0.59597799 - g * 0.2741761 - b * 0.32180189;
}
function rgb2q(r, g, b) {
	return r * 0.21147017 - g * 0.52261711 + b * 0.31114694;
}
function blend(c, a) {
	return 255 + (c - 255) * a;
}

/**
 * Built-in Lightweight PNG Reader/Writer
 */
function parsePNG(buffer) {
	let offset = 8;
	let width = 0,
		height = 0;
	let idatBuffers = [];

	while (offset < buffer.length) {
		const length = buffer.readUInt32BE(offset);
		const type = buffer.toString('ascii', offset + 4, offset + 8);
		const data = buffer.slice(offset + 8, offset + 8 + length);

		if (type === 'IHDR') {
			width = data.readUInt32BE(0);
			height = data.readUInt32BE(4);
		} else if (type === 'IDAT') {
			idatBuffers.push(data);
		} else if (type === 'IEND') {
			break;
		}
		offset += 12 + length;
	}

	const decompressed = zlib.inflateSync(Buffer.concat(idatBuffers));
	const rawData = Buffer.alloc(width * height * 4);
	const bytesPerPixel = 4;
	const scanlineLength = 1 + width * bytesPerPixel;

	for (let y = 0; y < height; y++) {
		const filter = decompressed[y * scanlineLength];
		const scanlineOffset = y * scanlineLength + 1;
		const rawOffset = y * width * 4;

		for (let x = 0; x < width * 4; x++) {
			let val = decompressed[scanlineOffset + x];
			let a = x >= 4 ? rawData[rawOffset + x - 4] : 0;
			let b = y > 0 ? rawData[(y - 1) * width * 4 + x] : 0;
			let c = x >= 4 && y > 0 ? rawData[(y - 1) * width * 4 + x - 4] : 0;

			if (filter === 1) val = (val + a) & 0xff;
			else if (filter === 2) val = (val + b) & 0xff;
			else if (filter === 3) val = (val + Math.floor((a + b) / 2)) & 0xff;
			else if (filter === 4) {
				let p = a + b - c;
				let pa = Math.abs(p - a),
					pb = Math.abs(p - b),
					pc = Math.abs(p - c);
				let pr = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
				val = (val + pr) & 0xff;
			}
			rawData[rawOffset + x] = val;
		}
	}

	return { width, height, data: rawData };
}

function writePNG(data, width, height) {
	const scanlineLength = 1 + width * 4;
	const raw = Buffer.alloc(height * scanlineLength);

	for (let y = 0; y < height; y++) {
		raw[y * scanlineLength] = 0;
		data.copy(raw, y * scanlineLength + 1, y * width * 4, (y + 1) * width * 4);
	}

	const compressed = zlib.deflateSync(raw);
	const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

	const ihdr = Buffer.alloc(13);
	ihdr.writeUInt32BE(width, 0);
	ihdr.writeUInt32BE(height, 4);
	ihdr[8] = 8;
	ihdr[9] = 6;
	ihdr[10] = 0;
	ihdr[11] = 0;
	ihdr[12] = 0;

	return Buffer.concat([
		signature,
		createChunk('IHDR', ihdr),
		createChunk('IDAT', compressed),
		createChunk('IEND', Buffer.alloc(0)),
	]);
}

function createChunk(type, data) {
	const len = Buffer.alloc(4);
	len.writeUInt32BE(data.length, 0);
	const typeBuf = Buffer.from(type, 'ascii');
	const body = Buffer.concat([typeBuf, data]);
	const crcBuf = Buffer.alloc(4);
	crcBuf.writeInt32BE(crc32(body), 0);
	return Buffer.concat([len, body, crcBuf]);
}

function crc32(buf) {
	let c = 0xffffffff;
	for (let i = 0; i < buf.length; i++) {
		c ^= buf[i];
		for (let j = 0; j < 8; j++) {
			c = (c >>> 1) ^ (-(c & 1) & 0xedb88320);
		}
	}
	return ~c;
}

/**
 * Stitch 3 images side-by-side: [Figma | Browser | Diff]
 */
function stitchComparison(data1, data2, dataDiff, width, height) {
	const totalWidth = width * 3;
	const stitchedData = Buffer.alloc(totalWidth * height * 4);
	const rowSize = width * 4;

	for (let y = 0; y < height; y++) {
		const destRowOffset = y * totalWidth * 4;
		const srcRowOffset = y * rowSize;

		data1.copy(stitchedData, destRowOffset, srcRowOffset, srcRowOffset + rowSize);
		data2.copy(stitchedData, destRowOffset + rowSize, srcRowOffset, srcRowOffset + rowSize);
		dataDiff.copy(stitchedData, destRowOffset + rowSize * 2, srcRowOffset, srcRowOffset + rowSize);
	}

	return writePNG(stitchedData, totalWidth, height);
}

/**
 * Generate Interactive Visual Comparison HTML
 */
function generateHtmlPreview(
	base64Figma,
	base64Browser,
	base64Diff,
	width,
	height,
	mismatchRate,
	diffPixels,
	totalPixels
) {
	const isPass = parseFloat(mismatchRate) <= 1.0;
	const isNear = parseFloat(mismatchRate) <= 5.0;
	const statusColor = isPass ? '#22c55e' : isNear ? '#eab308' : '#ef4444';
	const statusText = isPass ? 'PASS (< 1% diff)' : isNear ? 'NEAR (< 5% diff)' : 'FAIL (> 5% diff)';

	return `<!DOCTYPE html>
<html lang="en">
<head>
	<meta charset="UTF-8">
	<meta name="viewport" content="width=device-width, initial-scale=1.0">
	<title>UI Comparison - Pixelmatch Report</title>
	<style>
		:root {
			--bg: #0f172a;
			--panel: #1e293b;
			--border: #334155;
			--text: #f8fafc;
			--text-muted: #94a3b8;
			--accent: #38bdf8;
		}
		* { box-sizing: border-box; margin: 0; padding: 0; }
		body {
			background: var(--bg);
			color: var(--text);
			font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
			display: flex;
			flex-direction: column;
			min-height: 100vh;
		}
		header {
			background: var(--panel);
			border-b: 1px solid var(--border);
			padding: 14px 24px;
			display: flex;
			justify-content: space-between;
			align-items: center;
			flex-wrap: wrap;
			gap: 16px;
			position: sticky;
			top: 0;
			z-index: 100;
		}
		.title-group { display: flex; align-items: center; gap: 14px; }
		h1 { font-size: 1.1rem; font-weight: 700; letter-spacing: -0.02em; }
		.badge {
			padding: 4px 10px;
			border-radius: 9999px;
			font-size: 0.8rem;
			font-weight: 700;
			text-transform: uppercase;
			background: ${statusColor}22;
			color: ${statusColor};
			border: 1px solid ${statusColor}66;
		}
		.stats {
			display: flex;
			gap: 16px;
			font-size: 0.85rem;
			color: var(--text-muted);
		}
		.stats span strong { color: var(--text); }
		.controls {
			display: flex;
			align-items: center;
			gap: 10px;
		}
		.btn-group {
			display: flex;
			background: var(--bg);
			padding: 3px;
			border-radius: 8px;
			border: 1px solid var(--border);
		}
		.btn {
			background: transparent;
			border: none;
			color: var(--text-muted);
			padding: 6px 14px;
			font-size: 0.85rem;
			font-weight: 600;
			cursor: pointer;
			border-radius: 6px;
			transition: all 0.2s;
		}
		.btn.active {
			background: var(--panel);
			color: var(--accent);
			box-shadow: 0 1px 3px rgba(0,0,0,0.3);
		}
		.slider-bar {
			display: flex;
			align-items: center;
			gap: 8px;
			font-size: 0.8rem;
			color: var(--text-muted);
		}
		input[type=range] {
			accent-color: var(--accent);
			cursor: pointer;
		}
		main {
			flex: 1;
			padding: 24px;
			display: flex;
			justify-content: center;
			align-items: flex-start;
			overflow: auto;
		}
		.view-panel { display: none; width: 100%; max-width: 1400px; }
		.view-panel.active { display: block; }

		/* Mode 1: Split Slider */
		.split-container {
			position: relative;
			width: ${width}px;
			max-width: 100%;
			margin: 0 auto;
			border-radius: 8px;
			overflow: hidden;
			box-shadow: 0 10px 30px rgba(0,0,0,0.5);
			user-select: none;
			border: 1px solid var(--border);
		}
		.split-container img {
			display: block;
			width: 100%;
			height: auto;
			pointer-events: none;
		}
		.split-top {
			position: absolute;
			top: 0;
			left: 0;
			width: 50%;
			height: 100%;
			overflow: hidden;
			border-right: 2px solid var(--accent);
		}
		.split-top img {
			width: ${width}px;
			max-width: none;
		}
		.split-handle {
			position: absolute;
			top: 50%;
			left: 50%;
			transform: translate(-50%, -50%);
			width: 36px;
			height: 36px;
			background: var(--accent);
			color: #0f172a;
			border-radius: 50%;
			display: flex;
			align-items: center;
			justify-content: center;
			font-weight: bold;
			font-size: 14px;
			cursor: ew-resize;
			box-shadow: 0 0 12px rgba(0,0,0,0.5);
			pointer-events: none;
		}
		.split-label {
			position: absolute;
			top: 12px;
			padding: 4px 10px;
			background: rgba(15, 23, 42, 0.85);
			backdrop-filter: blur(4px);
			border-radius: 4px;
			font-size: 0.75rem;
			font-weight: 700;
			letter-spacing: 0.05em;
			border: 1px solid var(--border);
		}
		.label-left { left: 12px; color: var(--accent); }
		.label-right { right: 12px; color: #34d399; }

		/* Mode 2: Overlay */
		.overlay-container {
			position: relative;
			width: ${width}px;
			max-width: 100%;
			margin: 0 auto;
			border-radius: 8px;
			overflow: hidden;
			box-shadow: 0 10px 30px rgba(0,0,0,0.5);
			border: 1px solid var(--border);
		}
		.overlay-container img {
			display: block;
			width: 100%;
			height: auto;
		}
		.overlay-top {
			position: absolute;
			top: 0;
			left: 0;
			width: 100%;
			height: 100%;
			opacity: 0.5;
			transition: opacity 0.05s linear;
		}

		/* Mode 3: 3-Column */
		.three-col-grid {
			display: grid;
			grid-template-columns: repeat(3, 1fr);
			gap: 20px;
			width: 100%;
		}
		.col-card {
			background: var(--panel);
			border-radius: 8px;
			border: 1px solid var(--border);
			overflow: hidden;
			display: flex;
			flex-direction: column;
		}
		.col-header {
			padding: 10px 16px;
			font-size: 0.85rem;
			font-weight: 700;
			border-bottom: 1px solid var(--border);
			display: flex;
			justify-content: space-between;
		}
		.col-body img {
			width: 100%;
			height: auto;
			display: block;
		}
	</style>
</head>
<body>
	<header>
		<div class="title-group">
			<h1>🎨 Visual Diff Inspection</h1>
			<div class="badge">${statusText} (${mismatchRate}%)</div>
		</div>
		<div class="stats">
			<span>Dimensions: <strong>${width}×${height}px</strong></span>
			<span>Mismatch: <strong>${diffPixels.toLocaleString()}</strong> / ${totalPixels.toLocaleString()} px</span>
		</div>
		<div class="controls">
			<div class="btn-group">
				<button class="btn active" onclick="switchMode('split')">Split Slider</button>
				<button class="btn" onclick="switchMode('overlay')">Opacity Overlay</button>
				<button class="btn" onclick="switchMode('side')">3-Column View</button>
			</div>
			<div id="overlay-controls" class="slider-bar" style="display: none;">
				<span>Figma Opacity:</span>
				<input type="range" min="0" max="100" value="50" id="opacityRange" oninput="updateOpacity(this.value)">
				<button class="btn" style="padding: 4px 8px;" onclick="toggleBlink()">⚡ Blink</button>
			</div>
		</div>
	</header>

	<main>
		<!-- Mode 1: Split Slider -->
		<div id="panel-split" class="view-panel active">
			<div class="split-container" id="splitContainer">
				<img src="data:image/png;base64,${base64Browser}" alt="Browser Live">
				<div class="split-top" id="splitTop">
					<img src="data:image/png;base64,${base64Figma}" alt="Figma Mockup">
				</div>
				<div class="split-handle" id="splitHandle">⇄</div>
				<div class="split-label label-left">FIGMA MOCKUP</div>
				<div class="split-label label-right">LIVE BROWSER</div>
			</div>
		</div>

		<!-- Mode 2: Opacity Overlay -->
		<div id="panel-overlay" class="view-panel">
			<div class="overlay-container">
				<img src="data:image/png;base64,${base64Browser}" alt="Browser Base">
				<div class="overlay-top" id="overlayTop">
					<img src="data:image/png;base64,${base64Figma}" alt="Figma Layer">
				</div>
				<div class="split-label label-left">BASE: LIVE BROWSER</div>
				<div class="split-label label-right">OVERLAY: FIGMA</div>
			</div>
		</div>

		<!-- Mode 3: 3-Column Side-by-Side -->
		<div id="panel-side" class="view-panel">
			<div class="three-col-grid">
				<div class="col-card">
					<div class="col-header" style="color: var(--accent);">1. Figma Mockup (Target)</div>
					<div class="col-body"><img src="data:image/png;base64,${base64Figma}" alt="Figma"></div>
				</div>
				<div class="col-card">
					<div class="col-header" style="color: #34d399;">2. Live Browser (DOM)</div>
					<div class="col-body"><img src="data:image/png;base64,${base64Browser}" alt="Browser"></div>
				</div>
				<div class="col-card">
					<div class="col-header" style="color: #ef4444;">3. Pixel Difference (${mismatchRate}%)</div>
					<div class="col-body"><img src="data:image/png;base64,${base64Diff}" alt="Diff"></div>
				</div>
			</div>
		</div>
	</main>

	<script>
		function switchMode(mode) {
			document.querySelectorAll('.btn-group .btn').forEach((b, i) => {
				b.classList.toggle('active', (mode === 'split' && i === 0) || (mode === 'overlay' && i === 1) || (mode === 'side' && i === 2));
			});
			document.querySelectorAll('.view-panel').forEach(p => p.classList.remove('active'));
			document.getElementById('panel-' + mode).classList.add('active');
			document.getElementById('overlay-controls').style.display = mode === 'overlay' ? 'flex' : 'none';
			if (isBlinking) stopBlink();
		}

		// Split Slider logic
		const splitContainer = document.getElementById('splitContainer');
		const splitTop = document.getElementById('splitTop');
		const splitHandle = document.getElementById('splitHandle');
		let isDragging = false;

		function setSplitPos(clientX) {
			const rect = splitContainer.getBoundingClientRect();
			let x = clientX - rect.left;
			x = Math.max(0, Math.min(x, rect.width));
			const pct = (x / rect.width) * 100;
			splitTop.style.width = pct + '%';
			splitHandle.style.left = pct + '%';
		}

		splitContainer.addEventListener('mousedown', (e) => { isDragging = true; setSplitPos(e.clientX); });
		window.addEventListener('mouseup', () => isDragging = false);
		window.addEventListener('mousemove', (e) => { if (isDragging) setSplitPos(e.clientX); });
		splitContainer.addEventListener('touchstart', (e) => { isDragging = true; setSplitPos(e.touches[0].clientX); });
		window.addEventListener('touchend', () => isDragging = false);
		window.addEventListener('touchmove', (e) => { if (isDragging) setSplitPos(e.touches[0].clientX); });

		// Overlay logic
		const overlayTop = document.getElementById('overlayTop');
		function updateOpacity(val) {
			overlayTop.style.opacity = val / 100;
		}

		let blinkTimer = null;
		let isBlinking = false;
		function toggleBlink() {
			if (isBlinking) {
				stopBlink();
			} else {
				isBlinking = true;
				let show = false;
				blinkTimer = setInterval(() => {
					overlayTop.style.opacity = show ? '1' : '0';
					show = !show;
				}, 400);
			}
		}
		function stopBlink() {
			clearInterval(blinkTimer);
			isBlinking = false;
			overlayTop.style.opacity = document.getElementById('opacityRange').value / 100;
		}
	</script>
</body>
</html>`;
}

async function runDiff() {
	const args = process.argv.slice(2).filter((a) => !a.startsWith('--'));
	const flags = process.argv.slice(2).filter((a) => a.startsWith('--'));

	const diffDir = path.resolve(process.cwd(), 'diff');
	if (!fs.existsSync(diffDir)) fs.mkdirSync(diffDir, { recursive: true });

	// Tự động kiểm tra và dời file mockup nếu vô tình bị đẩy ra root
	['figma-mockup.png', 'browser-screenshot.png', 'diff.png', 'comparison.png'].forEach((fileName) => {
		const rootFile = path.resolve(process.cwd(), fileName);
		const targetFile = path.join(diffDir, fileName);
		if (fs.existsSync(rootFile)) {
			try {
				fs.copyFileSync(rootFile, targetFile);
				fs.unlinkSync(rootFile);
				console.log(`\x1b[33m[Warning] Đã tự động dời ${fileName} từ root vào thư mục diff/ (${targetFile})\x1b[0m`);
			} catch (err) {}
		}
	});

	// Mặc định luôn ưu tiên tuyệt đối thư mục diff/
	let file1 = args[0];
	let file2 = args[1];

	if (!file1) {
		if (fs.existsSync(path.join(diffDir, 'figma-mockup.png'))) {
			file1 = path.join('diff', 'figma-mockup.png');
		}
	}
	if (!file2) {
		if (fs.existsSync(path.join(diffDir, 'browser-screenshot.png'))) {
			file2 = path.join('diff', 'browser-screenshot.png');
		}
	}

	if (!file1 || !file2) {
		console.log('\x1b[1m\x1b[33m\n[Pixelmatch Visual Diff Tool]\x1b[0m');
		console.log('\x1b[36mUsage:\x1b[0m');
		console.log('  npm run diff\n  npm run diff ./diff/figma-mockup.png ./diff/browser-screenshot.png\n');
		console.log('  (LƯU Ý QUAN TRỌNG: Mọi file mockup và screenshot BẮT BUỘC lưu trong thư mục ./diff/)\n');
		console.log('\x1b[36mOptions:\x1b[0m');
		console.log('  --threshold=0.1   Matching threshold (0 to 1, default: 0.1)');
		console.log('\n\x1b[36mExample:\x1b[0m');
		console.log('  npm run diff\n  npm run diff ./diff/figma-mockup.png ./diff/browser-screenshot.png\n');
		return;
	}

	const img1Path = path.resolve(process.cwd(), file1);
	const img2Path = path.resolve(process.cwd(), file2);
	const outPath = path.resolve(process.cwd(), args[2] || path.join('diff', 'diff.png'));
	const comparisonPath = path.resolve(process.cwd(), path.join('diff', 'comparison.png'));
	const htmlPreviewPath = path.resolve(process.cwd(), path.join('diff', 'diff-preview.html'));

	let threshold = 0.1;
	const thresholdFlag = flags.find((f) => f.startsWith('--threshold='));
	if (thresholdFlag) {
		threshold = parseFloat(thresholdFlag.split('=')[1]) || 0.1;
	}

	if (!fs.existsSync(img1Path)) {
		console.error(`\x1b[31m[Error] File 1 not found: ${img1Path}\x1b[0m`);
		process.exit(1);
	}
	if (!fs.existsSync(img2Path)) {
		console.error(`\x1b[31m[Error] File 2 not found: ${img2Path}\x1b[0m`);
		process.exit(1);
	}

	let img1, img2;
	try {
		const PNG = require('pngjs').PNG;
		img1 = PNG.sync.read(fs.readFileSync(img1Path));
		img2 = PNG.sync.read(fs.readFileSync(img2Path));
	} catch (e) {
		img1 = parsePNG(fs.readFileSync(img1Path));
		img2 = parsePNG(fs.readFileSync(img2Path));
	}

	console.log('\x1b[1m\x1b[34m\n🔍 Running Pixelmatch Visual Comparison...\x1b[0m');
	console.log(`  File 1 (Figma)   : ${img1Path}`);
	console.log(`  File 2 (Browser) : ${img2Path}`);

	if (img1.width !== img2.width || img1.height !== img2.height) {
		console.log(
			`\x1b[33m⚠️ Resampling File 1 [${img1.width}x${img1.height}] to match File 2 [${img2.width}x${img2.height}] for accurate comparison...\x1b[0m`
		);
		const targetW = img2.width;
		const targetH = img2.height;
		const resampledData = Buffer.alloc(targetW * targetH * 4);
		const xRatio = img1.width / targetW;
		const yRatio = img1.height / targetH;

		for (let y = 0; y < targetH; y++) {
			for (let x = 0; x < targetW; x++) {
				const srcX = Math.min(Math.floor(x * xRatio), img1.width - 1);
				const srcY = Math.min(Math.floor(y * yRatio), img1.height - 1);
				const srcPos = (srcY * img1.width + srcX) * 4;
				const dstPos = (y * targetW + x) * 4;
				resampledData[dstPos] = img1.data[srcPos];
				resampledData[dstPos + 1] = img1.data[srcPos + 1];
				resampledData[dstPos + 2] = img1.data[srcPos + 2];
				resampledData[dstPos + 3] = img1.data[srcPos + 3];
			}
		}
		img1 = { width: targetW, height: targetH, data: resampledData };
	}

	const width = img2.width;
	const height = img2.height;
	const diffData = Buffer.alloc(width * height * 4);

	let pixelmatch = defaultPixelmatch;
	try {
		pixelmatch = require('pixelmatch');
	} catch (e) {
		// Use built-in Pixelmatch algorithm
	}

	let data1 = img1.data;
	let data2 = img2.data;

	const diffPixels = pixelmatch(data1, data2, diffData, width, height, {
		threshold: threshold,
	});

	// Write diff.png
	const diffBuffer = writePNG(diffData, width, height);
	fs.writeFileSync(outPath, diffBuffer);

	// Write stitched comparison.png [Figma | Browser | Diff]
	const stitchedBuffer = stitchComparison(data1, data2, diffData, width, height);
	fs.writeFileSync(comparisonPath, stitchedBuffer);

	// Write interactive diff-preview.html
	const figmaPngBuffer = writePNG(data1, width, height);
	const browserPngBuffer = writePNG(data2, width, height);
	const base64Figma = figmaPngBuffer.toString('base64');
	const base64Browser = browserPngBuffer.toString('base64');
	const base64Diff = diffBuffer.toString('base64');

	const totalPixels = width * height;
	const mismatchRate = ((diffPixels / totalPixels) * 100).toFixed(2);

	try {
		const cacheDiffDir = path.resolve(process.cwd(), '.cache/diff');
		fs.mkdirSync(cacheDiffDir, { recursive: true });
		const summary = {
			timestamp: new Date().toISOString(),
			width,
			height,
			totalPixels,
			diffPixels,
			mismatchRate: parseFloat(mismatchRate),
			status: parseFloat(mismatchRate) <= 1.0 ? 'PASS' : parseFloat(mismatchRate) <= 5.0 ? 'NEAR' : 'MISMATCH',
			outputs: { diff: outPath, comparison: comparisonPath, html: htmlPreviewPath },
		};
		fs.writeFileSync(path.join(cacheDiffDir, 'last-diff.json'), JSON.stringify(summary, null, '\t'), 'utf8');
	} catch (e) {
		// Non-fatal cache write error
	}

	const htmlContent = generateHtmlPreview(
		base64Figma,
		base64Browser,
		base64Diff,
		width,
		height,
		mismatchRate,
		diffPixels,
		totalPixels
	);
	fs.writeFileSync(htmlPreviewPath, htmlContent);

	console.log('\x1b[1m\n📊 Comparison Results:\x1b[0m');
	console.log(`  Dimensions compared : ${width}x${height}px`);
	console.log(`  Total pixels        : ${totalPixels.toLocaleString()}`);
	console.log(`  Mismatch pixels     : \x1b[1m${diffPixels.toLocaleString()}\x1b[0m`);
	console.log(`  Mismatch rate       : \x1b[1m${mismatchRate}%\x1b[0m\n`);

	console.log('\x1b[1m\x1b[36m📁 Generated Comparison Outputs:\x1b[0m');
	console.log(`  1. Diff Mask        : \x1b[32m${outPath}\x1b[0m`);
	console.log(`  2. Stitched Side-by-Side: \x1b[32m${comparisonPath}\x1b[0m [Figma | Browser | Diff]`);
	console.log(`  3. Interactive HTML : \x1b[32m${htmlPreviewPath}\x1b[0m (Open in browser to slide & inspect!)\n`);

	if (parseFloat(mismatchRate) <= 1.0) {
		console.log('\x1b[1m\x1b[32m✅ PASS: Designs match pixel-perfect standard (< 1% diff)!\x1b[0m\n');
	} else if (parseFloat(mismatchRate) <= 5.0) {
		console.log('\x1b[1m\x1b[33m⚠️ NEAR: Slight offset or antialiasing difference (< 5% diff).\x1b[0m\n');
	} else {
		console.log(
			'\x1b[1m\x1b[31m❌ MISMATCH: Layout or styles significantly differ. Inspect diff.png to adjust CSS.\x1b[0m\n'
		);
	}
}

runDiff().catch((err) => {
	console.error('\x1b[31m[Pixelmatch Error]:\x1b[0m', err);
	process.exit(1);
});
