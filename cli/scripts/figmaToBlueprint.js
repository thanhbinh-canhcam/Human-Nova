const fs = require('fs');
const path = require('path');
const {
	parseCompactSpec,
	inferPattern,
	normalizeRatio,
	toEven,
} = require('./scaffoldPatterns');

const CACHE_ROOT = path.join(process.cwd(), '.cache', 'figma');

function parseArgs(argv) {
	const args = {
		key: null,
		spec: null,
		module: 'Home',
		page: 'index',
		out: null,
		dryRun: false,
	};

	for (const arg of argv) {
		if (arg === '--dry-run') args.dryRun = true;
		else if (arg.startsWith('--key=')) args.key = arg.slice(6).trim();
		else if (arg.startsWith('--spec=')) args.spec = arg.slice(7).trim();
		else if (arg.startsWith('--module=')) args.module = arg.slice(9).trim();
		else if (arg.startsWith('--page=')) args.page = arg.slice(7).trim();
		else if (arg.startsWith('--out=')) args.out = arg.slice(6).trim();
	}
	return args;
}

function toPascalCase(str) {
	const cleaned = String(str || '')
		.replace(/[^a-zA-Z0-9\s]+/g, ' ')
		.trim();
	if (!cleaned) return '';
	return cleaned
		.split(/\s+/)
		.map((w) => w.charAt(0).toUpperCase() + w.slice(1))
		.join('')
		.replace(/\d+$/g, '');
}

function normalizeSectionName(rawTitle, moduleName, index) {
	let pascal = toPascalCase(rawTitle);
	if (!pascal) {
		const fallbacks = ['Banner', 'Overview', 'Showcase', 'Highlight', 'Gallery', 'Faq'];
		pascal = fallbacks[index % fallbacks.length];
	}
	const modPrefix = toPascalCase(moduleName) || 'Home';
	if (!pascal.startsWith(modPrefix)) {
		pascal = `${modPrefix}${pascal}`;
	}
	// Đảm bảo đúng chuẩn Rule 22: {Module}{Purpose} PascalCase, không số ở cuối
	pascal = pascal.replace(/[^a-zA-Z0-9]/g, '').replace(/\d+$/g, '');
	if (pascal === modPrefix) {
		pascal = `${modPrefix}Section`;
	}
	return pascal;
}

function parseBlockSignals(blockText) {
	const images = [];
	const ratios = [];
	const texts = [];
	let m;

	const imgRe = /\+PugImg\("([^"]+)"\)/g;
	while ((m = imgRe.exec(blockText)) !== null) {
		if (!images.includes(m[1])) images.push(m[1]);
	}

	const ratioRe = /ratio:pt-\[(\d+)_(\d+)\]/g;
	while ((m = ratioRe.exec(blockText)) !== null) {
		const r = `${toEven(m[1])}_${toEven(m[2])}`;
		if (!ratios.includes(r)) ratios.push(r);
	}

	const sizeSquareRe = /\bsize-\[(\d{2,4})px\]/g;
	while ((m = sizeSquareRe.exec(blockText)) !== null) {
		const s = toEven(m[1], 380);
		if (s >= 40 && s <= 2400) {
			const r = `${s}_${s}`;
			if (!ratios.includes(r)) ratios.push(r);
		}
	}

	const sizeRe = /\b(\d{2,4})\s*[x×]\s*(\d{2,4})\b/g;
	while ((m = sizeRe.exec(blockText)) !== null) {
		const w = toEven(m[1], 380);
		const h = toEven(m[2], 240);
		if (w >= 40 && h >= 40 && w <= 2400 && h <= 2400) {
			const r = `${h}_${w}`;
			if (!ratios.includes(r)) ratios.push(r);
		}
	}

	const textRe = /"([^"\n]{3,120})"/g;
	while ((m = textRe.exec(blockText)) !== null) {
		const txt = m[1].trim();
		if (!txt.includes('/') && !txt.startsWith('http') && !texts.includes(txt)) {
			texts.push(txt);
		}
	}

	const colsMatch = blockText.match(/\b(2|3|4|5|6)\s*(?:cols|columns|cột)\b/i);
	const cols = colsMatch ? Number(colsMatch[1]) : 3;

	return {
		images,
		ratios,
		texts,
		cols,
		hasSwiperTag: /@swiper|swiper|carousel|slider/i.test(blockText),
		suggestedPattern: /@swiper|swiper|carousel|slider/i.test(blockText)
			? 'swiper-section'
			: /\b(faq|accordion|collapse)\b/i.test(blockText)
				? 'accordion'
				: /\b(tab|tabs|filter)\b/i.test(blockText)
					? 'tabs'
					: /\b(banner|hero)\b/i.test(blockText)
						? 'hero'
						: /\b(about|intro|story|split)\b/i.test(blockText)
							? 'split-content'
							: 'card-grid',
	};
}

const METADATA_HEADING_RE = /^(?:\d+\.\s*)?(?:Linked Assets|Design Variables|Unused Design Variables|Clean Component Structure|Motion Context|Figma Comments)\b/i;

function splitSpecIntoSections(specContent) {
	const lines = String(specContent || '').replace(/^\uFEFF/, '').split(/\r?\n/);
	const blocks = [];
	let current = null;

	for (const line of lines) {
		const hMatch = line.match(/^##\s+(?:Section\s*\d*[:\-]?\s*)?(.+)$/i);
		if (hMatch) {
			if (current) blocks.push(current);
			current = { heading: hMatch[1].trim(), body: [] };
		} else if (current) {
			current.body.push(line);
		}
	}
	if (current) blocks.push(current);

	return blocks.filter(
		(b) => !METADATA_HEADING_RE.test(b.heading) && (b.body.join('\n').trim().length > 0 || b.heading.length > 0)
	);
}

function resolveSpecPath(args) {
	if (args.spec) {
		const abs = path.isAbsolute(args.spec) ? args.spec : path.join(process.cwd(), args.spec);
		if (!fs.existsSync(abs)) {
			throw new Error(`Không tìm thấy compact-spec: ${abs}`);
		}
		return { specPath: abs, cacheDir: path.dirname(abs), cacheKey: args.key || path.basename(path.dirname(abs)) };
	}

	let key = args.key;
	if (!key && fs.existsSync(CACHE_ROOT)) {
		const dirs = fs.readdirSync(CACHE_ROOT).filter((d) => {
			const p = path.join(CACHE_ROOT, d, 'compact-spec.md');
			return fs.existsSync(p);
		});
		if (dirs.length === 1) {
			key = dirs[0];
		} else if (dirs.length > 1) {
			dirs.sort((a, b) => {
				const ma = fs.statSync(path.join(CACHE_ROOT, a, 'compact-spec.md')).mtimeMs;
				const mb = fs.statSync(path.join(CACHE_ROOT, b, 'compact-spec.md')).mtimeMs;
				return mb - ma;
			});
			key = dirs[0];
		}
	}

	if (!key) {
		throw new Error('Không tìm thấy cache Figma trong .cache/figma/. Hãy truyền --key=<cacheKey> hoặc --spec=<file>.');
	}

	const cacheDir = path.join(CACHE_ROOT, key);
	const specPath = path.join(cacheDir, 'compact-spec.md');
	if (!fs.existsSync(specPath)) {
		throw new Error(`Không tìm thấy ${specPath}. Hãy chạy npm run figma "<URL>" trước.`);
	}

	return { specPath, cacheDir, cacheKey: key };
}

const FONT_TOKEN_MAP = {
	72: '.heading-72',
	48: '.heading-1',
	36: '.heading-2',
	30: '.heading-3',
	24: '.heading-4 (or .title-24 for icon)',
	20: '.heading-5 / .body-0 (or .title-20 for icon)',
	18: '.heading-6 / .body-1 (or .title-18 for icon)',
	16: '.body-2 (or .title-16 for icon)',
	14: '.heading-7 / .body-3 (or .title-14 for icon)',
	12: '.body-5',
	64: '.title-64 (icon ONLY)',
	40: '.title-40 (icon ONLY)',
	32: '.title-32 (icon ONLY)',
	28: '.title-28 (icon ONLY)',
};

function analyzeFigmaTokens(specText) {
	const matched = [];
	const customFallback = [];
	const seen = new Set();
	const addMatch = (raw, token) => {
		const k = `${raw}=>${token}`;
		if (!seen.has(k)) {
			seen.add(k);
			matched.push({ figma: raw, projectToken: token });
		}
	};
	const addCustom = (raw, note) => {
		const k = `custom:${raw}`;
		if (!seen.has(k)) {
			seen.add(k);
			customFallback.push({ figma: raw, fallback: note });
		}
	};

	let m;
	const gapRe = /\b(gap(?:-[xy])?)-(\d+(?:\.\d+)?)\b/g;
	while ((m = gapRe.exec(specText)) !== null) {
		const num = parseFloat(m[2]);
		if (num >= 8) addMatch(m[0], `${m[1]}-base`);
	}

	const spRe = /\b(p|py|px|pt|pb|pl|pr|m|my|mx|mt|mb|ml|mr)-(\d+(?:\.\d+)?)\b/g;
	const secMap = { 10: 'base', 15: '60', 20: '80', 25: '100' };
	while ((m = spRe.exec(specText)) !== null) {
		const num = parseFloat(m[2]);
		if (num === 10) addMatch(m[0], `${m[1]}-base`);
		else if (secMap[num]) addMatch(m[0], `section-${m[1]}-${secMap[num]}`);
		else if (num > 0) addCustom(m[0], `${m[0]} (Tailwind spacing = ${num * 4}px)`);
	}

	const pxTextRe = /(?:--font\\?\/size\\?\/[^,)]+,|\btext-)(\d{2})(?:px|\b)/g;
	while ((m = pxTextRe.exec(specText)) !== null) {
		const px = Number(m[1]);
		if (FONT_TOKEN_MAP[px]) addMatch(m[0], FONT_TOKEN_MAP[px]);
	}

	const radiusRe = /\brounded-(3xl|2xl|xl|lg|md|sm)\b/g;
	const radMap = { '3xl': 'rounded-6 (24px)', '2xl': 'rounded-4 (16px)', xl: 'rounded-3 (12px)', lg: 'rounded-2 (8px)', md: 'rounded-1.5 (6px)', sm: 'rounded-0.5 (2px)' };
	while ((m = radiusRe.exec(specText)) !== null) {
		addCustom(m[0], radMap[m[1]]);
	}

	const sizeCustomRe = /\b(h|w|min-w|max-w)-(\d+(?:\.\d+)?)\b/g;
	while ((m = sizeCustomRe.exec(specText)) !== null) {
		const num = parseFloat(m[2]);
		if (num >= 20) addCustom(m[0], `${m[0]} (${num * 4}px)`);
	}

	return { matched, customFallback };
}

function compileBlueprint({ specPath, cacheDir, moduleName, pageName }) {
	const specContent = fs.readFileSync(specPath, 'utf8');
	const rawBlocks = splitSpecIntoSections(specContent);
	const usedNames = new Set();

	let sections = [];
	if (rawBlocks.length > 0) {
		sections = rawBlocks.map((blk, idx) => {
			const bodyText = `${blk.heading}\n${blk.body.join('\n')}`;
			const sig = parseBlockSignals(bodyText);
			let secName = normalizeSectionName(blk.heading, moduleName, idx);
			if (usedNames.has(secName)) {
				const suffixes = ['Alpha', 'Beta', 'Gamma', 'Delta', 'Extra'];
				secName = `${secName}${suffixes[idx % suffixes.length]}`;
			}
			usedNames.add(secName);

			const pattern = inferPattern(secName, sig, 'auto');
			const ratio = normalizeRatio(sig.ratios[0], pattern === 'hero' ? '800_1920' : '240_380');

			return {
				section: secName,
				pattern,
				ratio,
				cols: sig.cols,
				title: sig.texts[0] || blk.heading || secName,
				subtitle: sig.texts[1] || 'Subtitle',
				images: sig.images.slice(0, 6),
			};
		});
	} else {
		const globalSpec = parseCompactSpec(cacheDir);
		const secName = normalizeSectionName('Main', moduleName, 0);
		const pattern = inferPattern(secName, globalSpec, 'auto');
		sections.push({
			section: secName,
			pattern,
			ratio: normalizeRatio(globalSpec.ratios[0], '240_380'),
			cols: 3,
			title: globalSpec.texts[0] || secName,
			subtitle: globalSpec.texts[1] || 'Subtitle',
			images: globalSpec.images.slice(0, 6),
		});
	}

	const tokenMap = analyzeFigmaTokens(specContent);

	return {
		module: moduleName,
		page: pageName,
		tokenMap,
		sections,
	};
}

function main() {
	const args = parseArgs(process.argv.slice(2));
	const resolved = resolveSpecPath(args);
	const blueprint = compileBlueprint({
		specPath: resolved.specPath,
		cacheDir: resolved.cacheDir,
		moduleName: args.module,
		pageName: args.page,
	});

	const jsonOutput = JSON.stringify(blueprint, null, '\t') + '\n';

	if (args.dryRun) {
		console.log(`🧪 [DRY-RUN] Compiled ${blueprint.sections.length} section(s) from ${path.relative(process.cwd(), resolved.specPath)}:`);
		console.log(jsonOutput);
		return;
	}

	const outPath = args.out
		? (path.isAbsolute(args.out) ? args.out : path.join(process.cwd(), args.out))
		: path.join(resolved.cacheDir, 'blueprint.json');

	fs.mkdirSync(path.dirname(outPath), { recursive: true });
	fs.writeFileSync(outPath, jsonOutput, 'utf8');
	console.log(`✅ Đã biên dịch blueprint (${blueprint.sections.length} section) -> ${path.relative(process.cwd(), outPath)}`);
	console.log(`👉 Bước tiếp theo: npm run codegen:page -- --spec=${path.relative(process.cwd(), outPath).replace(/\\/g, '/')}`);
}

if (require.main === module) {
	try {
		main();
	} catch (err) {
		console.error(`❌ [figma:to-blueprint] ${err.message}`);
		process.exit(1);
	}
}

module.exports = {
	compileBlueprint,
	splitSpecIntoSections,
	normalizeSectionName,
};
