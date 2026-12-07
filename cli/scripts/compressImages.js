const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { execFileSync } = require('child_process');
const chalk = require('chalk');

const SUPPORTED_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.svg']);
const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const STRIP_PNG_CHUNKS = new Set(['tEXt', 'zTXt', 'iTXt', 'tIME', 'eXIf', 'pHYs']);

const RASTER_TO_WEBP_EXTS = new Set(['.png', '.jpg', '.jpeg']);
let cachedSharp = undefined;
let cachedSvgo = undefined;
let cachedPython = undefined;

function hasPythonPillow() {
	if (cachedPython !== undefined) return cachedPython;
	try {
		execFileSync('python', ['-c', 'import PIL.Image'], { stdio: 'ignore' });
		cachedPython = true;
	} catch {
		cachedPython = false;
	}
	return cachedPython;
}

function loadSharp() {
	if (cachedSharp !== undefined) return cachedSharp;
	try {
		cachedSharp = require('sharp');
	} catch {
		cachedSharp = null;
	}
	return cachedSharp;
}

function loadSvgo() {
	if (cachedSvgo !== undefined) return cachedSvgo;
	try {
		cachedSvgo = require('svgo');
	} catch {
		cachedSvgo = null;
	}
	return cachedSvgo;
}

const CRC_TABLE = (() => {
	const table = new Uint32Array(256);
	for (let n = 0; n < 256; n++) {
		let c = n;
		for (let k = 0; k < 8; k++) {
			c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
		}
		table[n] = c >>> 0;
	}
	return table;
})();

function crc32(buf) {
	let c = 0xffffffff;
	for (let i = 0; i < buf.length; i++) {
		c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
	}
	return (c ^ 0xffffffff) >>> 0;
}

function buildPngChunk(type, data) {
	const typeBuf = Buffer.from(type, 'ascii');
	const lenBuf = Buffer.alloc(4);
	lenBuf.writeUInt32BE(data.length, 0);
	const crcInput = Buffer.concat([typeBuf, data]);
	const crcBuf = Buffer.alloc(4);
	crcBuf.writeUInt32BE(crc32(crcInput), 0);
	return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function compressPngPureNode(filePath) {
	const input = fs.readFileSync(filePath);
	if (input.length < 8 || !input.subarray(0, 8).equals(PNG_SIGNATURE)) {
		return { changed: false, beforeBytes: input.length, afterBytes: input.length, engine: 'none' };
	}

	const chunksBeforeIdat = [];
	const chunksAfterIdat = [];
	const idatParts = [];
	let seenIdat = false;
	let offset = 8;

	while (offset + 12 <= input.length) {
		const length = input.readUInt32BE(offset);
		const type = input.subarray(offset + 4, offset + 8).toString('ascii');
		const dataStart = offset + 8;
		const dataEnd = dataStart + length;
		if (dataEnd + 4 > input.length) break;

		const data = input.subarray(dataStart, dataEnd);
		if (type === 'IDAT') {
			seenIdat = true;
			idatParts.push(data);
		} else if (!STRIP_PNG_CHUNKS.has(type)) {
			const rawChunk = input.subarray(offset, dataEnd + 4);
			if (seenIdat) {
				chunksAfterIdat.push(rawChunk);
			} else {
				chunksBeforeIdat.push(rawChunk);
			}
		}

		offset = dataEnd + 4;
		if (type === 'IEND') break;
	}

	if (idatParts.length === 0) {
		return { changed: false, beforeBytes: input.length, afterBytes: input.length, engine: 'none' };
	}

	let recompressedIdat;
	try {
		const rawPixels = zlib.inflateSync(Buffer.concat(idatParts));
		recompressedIdat = zlib.deflateSync(rawPixels, { level: 9 });
	} catch {
		return { changed: false, beforeBytes: input.length, afterBytes: input.length, engine: 'none' };
	}

	const output = Buffer.concat([
		PNG_SIGNATURE,
		...chunksBeforeIdat,
		buildPngChunk('IDAT', recompressedIdat),
		...chunksAfterIdat,
	]);

	if (output.length < input.length) {
		fs.writeFileSync(filePath, output);
		return { changed: true, beforeBytes: input.length, afterBytes: output.length, engine: 'zlib-png' };
	}
	return { changed: false, beforeBytes: input.length, afterBytes: input.length, engine: 'zlib-png' };
}

function compressJpgWindows(filePath, quality = 82) {
	const beforeBytes = fs.statSync(filePath).size;
	if (process.platform !== 'win32') {
		return { changed: false, beforeBytes, afterBytes: beforeBytes, engine: 'none' };
	}

	const tmpPath = `${filePath}.tmp.jpg`;
	const safeSrc = filePath.replace(/'/g, "''");
	const safeDst = tmpPath.replace(/'/g, "''");
	const psScript = [
		'Add-Type -AssemblyName System.Drawing;',
		`$img = [System.Drawing.Image]::FromFile('${safeSrc}');`,
		'try {',
		'  $codec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq "image/jpeg" } | Select-Object -First 1;',
		'  $enc = [System.Drawing.Imaging.Encoder]::Quality;',
		'  $params = New-Object System.Drawing.Imaging.EncoderParameters(1);',
		`  $params.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter($enc, [long]${Math.round(quality)});`,
		`  $img.Save('${safeDst}', $codec, $params);`,
		'} finally {',
		'  $img.Dispose();',
		'}',
	].join(' ');

	try {
		execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', psScript], {
			stdio: 'ignore',
			timeout: 15000,
		});
		if (fs.existsSync(tmpPath)) {
			const afterBytes = fs.statSync(tmpPath).size;
			if (afterBytes > 0 && afterBytes < beforeBytes) {
				fs.renameSync(tmpPath, filePath);
				return { changed: true, beforeBytes, afterBytes, engine: 'dotnet-jpg' };
			}
			fs.unlinkSync(tmpPath);
		}
	} catch {
		if (fs.existsSync(tmpPath)) {
			try {
				fs.unlinkSync(tmpPath);
			} catch {
				// ignore cleanup error
			}
		}
	}

	return { changed: false, beforeBytes, afterBytes: beforeBytes, engine: 'dotnet-jpg' };
}

function compressSvg(filePath) {
	const svgo = loadSvgo();
	const raw = fs.readFileSync(filePath, 'utf-8');
	const beforeBytes = Buffer.byteLength(raw, 'utf-8');
	if (!svgo) {
		return { changed: false, beforeBytes, afterBytes: beforeBytes, engine: 'none' };
	}

	try {
		const result = svgo.optimize(raw, {
			path: filePath,
			multipass: true,
			plugins: [
				{
					name: 'preset-default',
					params: {
						overrides: {
							removeViewBox: false,
						},
					},
				},
			],
		});
		if (result && typeof result.data === 'string') {
			const afterBytes = Buffer.byteLength(result.data, 'utf-8');
			if (afterBytes > 0 && afterBytes < beforeBytes) {
				fs.writeFileSync(filePath, result.data, 'utf-8');
				return { changed: true, beforeBytes, afterBytes, engine: 'svgo' };
			}
		}
	} catch {
		// keep original svg if svgo fails
	}

	return { changed: false, beforeBytes, afterBytes: beforeBytes, engine: 'svgo' };
}

async function compressWithSharp(filePath, ext, options = {}) {
	const sharp = loadSharp();
	if (!sharp) return null;

	const quality = Number(options.quality) || 82;
	const maxWidth = Number(options.maxWidth) || 0;
	const beforeBytes = fs.statSync(filePath).size;

	try {
		let pipeline = sharp(filePath, { failOn: 'none' });
		if (maxWidth > 0) {
			pipeline = pipeline.resize({ width: maxWidth, withoutEnlargement: true });
		}

		if (ext === '.png') {
			pipeline = pipeline.png({ compressionLevel: 9, palette: true, quality });
		} else if (ext === '.jpg' || ext === '.jpeg') {
			pipeline = pipeline.jpeg({ quality, mozjpeg: true });
		} else if (ext === '.webp') {
			pipeline = pipeline.webp({ quality });
		} else {
			return null;
		}

		const outBuf = await pipeline.toBuffer();
		if (outBuf.length > 0 && outBuf.length < beforeBytes) {
			fs.writeFileSync(filePath, outBuf);
			return { changed: true, beforeBytes, afterBytes: outBuf.length, engine: 'sharp' };
		}
		return { changed: false, beforeBytes, afterBytes: beforeBytes, engine: 'sharp' };
	} catch {
		return null;
	}
}

async function convertRasterToWebp(filePath, options = {}) {
	const ext = path.extname(filePath).toLowerCase();
	if (!RASTER_TO_WEBP_EXTS.has(ext)) return null;

	const quality = Number(options.quality) || 82;
	const maxWidth = Number(options.maxWidth) || 0;
	const beforeBytes = fs.statSync(filePath).size;
	const webpPath = filePath.slice(0, -ext.length) + '.webp';

	const sharp = loadSharp();
	if (sharp) {
		try {
			let pipeline = sharp(filePath, { failOn: 'none' });
			if (maxWidth > 0) {
				pipeline = pipeline.resize({ width: maxWidth, withoutEnlargement: true });
			}
			const outBuf = await pipeline.webp({ quality }).toBuffer();
			if (outBuf.length > 0) {
				fs.writeFileSync(webpPath, outBuf);
				if (fs.existsSync(webpPath) && webpPath !== filePath) fs.unlinkSync(filePath);
				return {
					changed: true,
					convertedToWebp: true,
					outputPath: webpPath,
					beforeBytes,
					afterBytes: outBuf.length,
					engine: 'sharp-webp',
				};
			}
		} catch {
			// fallback to Python Pillow
		}
	}

	if (!hasPythonPillow()) return null;
	try {
		const pyScript = [
			'import sys',
			'from PIL import Image',
			'src, dst, q, mw = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4])',
			'img = Image.open(src)',
			'if mw > 0 and img.width > mw:',
			'    h = max(1, int(img.height * (mw / img.width)))',
			'    img = img.resize((mw, h), Image.Resampling.LANCZOS)',
			'if img.mode not in ("RGB", "RGBA"):',
			'    img = img.convert("RGBA" if "A" in img.getbands() else "RGB")',
			'img.save(dst, "WEBP", quality=q, method=6)',
		].join('\n');
		execFileSync('python', ['-c', pyScript, filePath, webpPath, String(quality), String(maxWidth)], {
			stdio: 'ignore',
		});
		if (fs.existsSync(webpPath)) {
			const afterBytes = fs.statSync(webpPath).size;
			if (afterBytes > 0) {
				if (webpPath !== filePath) fs.unlinkSync(filePath);
				return {
					changed: true,
					convertedToWebp: true,
					outputPath: webpPath,
					beforeBytes,
					afterBytes,
					engine: 'pillow-webp',
				};
			}
		}
	} catch {
		// keep original file if conversion fails
	}
	return null;
}

async function compressImageFile(filePath, options = {}) {
	if (!filePath || !fs.existsSync(filePath)) {
		return { skipped: true, changed: false, beforeBytes: 0, afterBytes: 0, savedBytes: 0, engine: 'missing' };
	}

	const ext = path.extname(filePath).toLowerCase();
	if (!SUPPORTED_EXTS.has(ext)) {
		return { skipped: true, changed: false, beforeBytes: 0, afterBytes: 0, savedBytes: 0, engine: 'unsupported' };
	}

	// Never convert SVG icons/vectors to WebP; keep them as optimized SVG
	if (ext === '.svg') {
		const res = compressSvg(filePath);
		return {
			skipped: false,
			convertedToWebp: false,
			outputPath: filePath,
			...res,
			savedBytes: Math.max(0, res.beforeBytes - res.afterBytes),
		};
	}

	if (options.toWebp && RASTER_TO_WEBP_EXTS.has(ext)) {
		const webpRes = await convertRasterToWebp(filePath, options);
		if (webpRes) {
			return {
				skipped: false,
				...webpRes,
				savedBytes: Math.max(0, webpRes.beforeBytes - webpRes.afterBytes),
			};
		}
	}

	let res;
	const sharpRes = await compressWithSharp(filePath, ext, options);
	if (sharpRes) {
		res = sharpRes;
	} else if (ext === '.png') {
		res = compressPngPureNode(filePath);
	} else if (ext === '.jpg' || ext === '.jpeg') {
		res = compressJpgWindows(filePath, Number(options.quality) || 82);
	} else {
		const size = fs.statSync(filePath).size;
		res = { changed: false, beforeBytes: size, afterBytes: size, engine: 'none' };
	}

	return {
		skipped: false,
		convertedToWebp: false,
		outputPath: filePath,
		...res,
		savedBytes: Math.max(0, res.beforeBytes - res.afterBytes),
	};
}

function collectImageFiles(dirPath) {
	const results = [];
	if (!fs.existsSync(dirPath)) return results;

	const stat = fs.statSync(dirPath);
	if (stat.isFile()) {
		if (SUPPORTED_EXTS.has(path.extname(dirPath).toLowerCase())) {
			results.push(dirPath);
		}
		return results;
	}

	for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
		const fullPath = path.join(dirPath, entry.name);
		if (entry.isDirectory()) {
			results.push(...collectImageFiles(fullPath));
		} else if (entry.isFile() && SUPPORTED_EXTS.has(path.extname(entry.name).toLowerCase())) {
			results.push(fullPath);
		}
	}
	return results;
}

async function compressDirectory(targetPath, options = {}) {
	const files = collectImageFiles(targetPath);
	let compressedFiles = 0;
	let totalBefore = 0;
	let totalAfter = 0;
	const details = [];

	for (const file of files) {
		const res = await compressImageFile(file, options);
		if (res.skipped) continue;
		totalBefore += res.beforeBytes;
		totalAfter += res.afterBytes;
		if (res.changed) compressedFiles++;
		details.push({ file, ...res });
	}

	return {
		totalFiles: files.length,
		compressedFiles,
		totalBefore,
		totalAfter,
		savedBytes: Math.max(0, totalBefore - totalAfter),
		details,
	};
}

function formatBytes(bytes) {
	if (bytes < 1024) return `${bytes} B`;
	if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
	return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

async function main() {
	const args = process.argv.slice(2);
	const flags = args.filter((a) => a.startsWith('--'));
	const positional = args.filter((a) => !a.startsWith('--'));

	const dirFlag = flags.find((f) => f.startsWith('--dir='));
	const qualityFlag = flags.find((f) => f.startsWith('--quality='));
	const maxWidthFlag = flags.find((f) => f.startsWith('--max-width='));
	const toWebp = flags.includes('--webp');

	const targetRaw = dirFlag ? dirFlag.split('=').slice(1).join('=') : positional[0] || 'src/assets/img/figma';
	const targetPath = path.resolve(process.cwd(), targetRaw);
	const quality = qualityFlag ? Number(qualityFlag.split('=')[1]) : 82;
	const maxWidth = maxWidthFlag ? Number(maxWidthFlag.split('=')[1]) : 0;

	if (!fs.existsSync(targetPath)) {
		console.error(chalk.red(`✖ Không tìm thấy thư mục/file: ${targetRaw}`));
		process.exit(1);
	}

	const hasSharp = Boolean(loadSharp());
	const hasSvgo = Boolean(loadSvgo());
	const hasPillow = hasPythonPillow();
	console.log(
		chalk.cyan(
			`\n▶ Đang nén ảnh tại ${path.relative(process.cwd(), targetPath) || '.'} (quality=${quality}${maxWidth ? `, maxWidth=${maxWidth}` : ''}${toWebp ? ', webp=on (giữ nguyên SVG)' : ''})...`
		)
	);
	console.log(
		chalk.gray(
			`  Engines: ${hasSharp ? 'sharp' : hasPillow ? 'pillow-webp + pure-node-png + dotnet-jpg' : 'pure-node-png + dotnet-jpg'}${hasSvgo ? ' + svgo' : ''}`
		)
	);

	const summary = await compressDirectory(targetPath, { quality, maxWidth, toWebp });
	for (const item of summary.details) {
		const rel = path.relative(process.cwd(), item.file).replace(/\\/g, '/');
		if (item.changed) {
			const pct = item.beforeBytes > 0 ? Math.round((item.savedBytes / item.beforeBytes) * 100) : 0;
			console.log(
				chalk.green(
					`  ✔ ${rel}: ${formatBytes(item.beforeBytes)} ➔ ${formatBytes(item.afterBytes)} (-${pct}%, ${item.engine})`
				)
			);
		}
	}

	const totalPct = summary.totalBefore > 0 ? Math.round((summary.savedBytes / summary.totalBefore) * 100) : 0;
	console.log(
		chalk.bold.green(
			`\n✔ Hoàn tất: ${summary.compressedFiles}/${summary.totalFiles} ảnh được tối ưu | ${formatBytes(summary.totalBefore)} ➔ ${formatBytes(summary.totalAfter)} (Tiết kiệm ${formatBytes(summary.savedBytes)} / -${totalPct}%)\n`
		)
	);
}

if (require.main === module) {
	main().catch((err) => {
		console.error(chalk.red('✖ Lỗi nén ảnh:'), err.message || err);
		process.exit(1);
	});
}

module.exports = {
	compressImageFile,
	compressDirectory,
	formatBytes,
	SUPPORTED_EXTS,
};
