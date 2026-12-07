const fs = require('fs');
const path = require('path');

const ROOT = process.cwd();
const OUT_DIR = path.resolve(ROOT, '.cache/context');

function ensureDir(dir) {
	if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

function walkFiles(dir, extFilter = null, results = []) {
	if (!fs.existsSync(dir)) return results;
	for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
		const full = path.join(dir, entry.name);
		if (entry.isDirectory()) {
			walkFiles(full, extFilter, results);
		} else if (!extFilter || extFilter(entry.name)) {
			results.push(full);
		}
	}
	return results;
}

function getImageDimensions(filePath) {
	try {
		const ext = path.extname(filePath).toLowerCase();
		const buf = fs.readFileSync(filePath);
		if (ext === '.png' && buf.length >= 24 && buf.toString('ascii', 1, 4) === 'PNG') {
			return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
		}
		if (ext === '.gif' && buf.length >= 10 && buf.toString('ascii', 0, 3) === 'GIF') {
			return { w: buf.readUInt16LE(6), h: buf.readUInt16LE(8) };
		}
		if ((ext === '.jpg' || ext === '.jpeg') && buf.length >= 4 && buf[0] === 0xff && buf[1] === 0xd8) {
			let offset = 2;
			while (offset < buf.length - 8) {
				if (buf[offset] !== 0xff) {
					offset++;
					continue;
				}
				const marker = buf[offset + 1];
				if (marker >= 0xc0 && marker <= 0xc3) {
					return { h: buf.readUInt16BE(offset + 5), w: buf.readUInt16BE(offset + 7) };
				}
				const len = buf.readUInt16BE(offset + 2);
				if (len < 2) break;
				offset += 2 + len;
			}
		}
		if (ext === '.svg') {
			const text = buf.toString('utf8', 0, Math.min(buf.length, 2048));
			const vb = text.match(/viewBox=["']\s*[\d.-]+\s+[\d.-]+\s+([\d.]+)\s+([\d.]+)/i);
			if (vb) return { w: Math.round(parseFloat(vb[1])), h: Math.round(parseFloat(vb[2])) };
		}
	} catch {
		// Ignore parse errors
	}
	return null;
}

function buildTokensIndex() {
	const twPath = path.resolve(ROOT, 'tailwind.config.js');
	const sassVarPath = path.resolve(ROOT, 'src/components/tailwind/styles-variants.sass');
	let twConfig = {};
	try {
		delete require.cache[require.resolve(twPath)];
		twConfig = require(twPath);
	} catch {
		// Fallback to empty
	}

	const twSource = fs.existsSync(twPath) ? fs.readFileSync(twPath, 'utf8') : '';
	const sassVars = fs.existsSync(sassVarPath) ? fs.readFileSync(sassVarPath, 'utf8').trim() : '';

	const theme = twConfig.theme || {};
	const extendColors = (theme.extend && theme.extend.colors) || {};
	const screens = theme.screens || {};
	const fonts = theme.fontFamily || {};

	const colorLines = [];
	for (const [group, val] of Object.entries(extendColors)) {
		if (typeof val === 'string') {
			colorLines.push(`- \`${group}\`: \`${val}\``);
		} else if (val && typeof val === 'object') {
			const pairs = Object.entries(val)
				.map(([k, v]) => `\`${group}-${k}\` (${v})`)
				.join(', ');
			colorLines.push(`- **${group}**: ${pairs}`);
		}
	}

	const typoBlockMatch = twSource.match(/const typography = \{([\s\S]*?)\};/);
	const typoRows = [];
	if (typoBlockMatch) {
		const re = /'([^']+)':\s*\{([^}]+)\}/g;
		let m;
		while ((m = re.exec(typoBlockMatch[1])) !== null) {
			const cls = m[1];
			const props = m[2].trim().replace(/\s+/g, ' ');
			const minM = props.match(/min:\s*(\d+)/);
			const maxM = props.match(/max:\s*(\d+)/);
			const maxVal = maxM ? Number(maxM[1]) : 0;
			const minVal = minM ? Number(minM[1]) : Math.round(maxVal * 0.75);
			const lhM = props.match(/lh:\s*'([^']+)'/);
			const fwM = props.match(/fw:\s*'([^']+)'/);
			const lsM = props.match(/ls:\s*'([^']+)'/);
			const kind = cls.startsWith('.title-') ? 'Icon ONLY' : 'Text ONLY';
			typoRows.push(
				`| \`${cls}\` | ${minVal}px ➔ ${maxVal}px | ${lhM ? lhM[1] : '-'} | ${fwM ? fwM[1] : '-'} | ${lsM ? lsM[1] : '-'} | ${kind} |`
			);
		}
	}

	const screenList = Object.entries(screens)
		.map(([k, v]) => (typeof v === 'string' ? `\`${k}\`: ${v}` : `\`${k}\`: max ${v.max}`))
		.join(' · ');

	const fontList = Object.entries(fonts)
		.map(([k, v]) => `\`font-${k}\` (${Array.isArray(v) ? v[0] : v})`)
		.join(' · ');

	const md = [
		'# Tokens Index (Auto-generated from `tailwind.config.js` & `styles-variants.sass`)',
		'',
		'> Read this file instead of `tailwind.config.js` (975+ lines). Re-run `npm run tokens:index` after token updates.',
		'',
		'## 1. Breakpoints & Fonts',
		`- **Screens**: ${screenList}`,
		`- **Fonts**: ${fontList}`,
		'',
		'## 2. Color Tokens (`bg-*`, `text-*`, `border-*`)',
		...colorLines,
		sassVars ? `\n### SASS Root Variables (\`styles-variants.sass\`)\n\`\`\`sass\n${sassVars.split('\n').slice(0, 7).join('\n')}\n\`\`\`` : '',
		'',
		'## 3. Typography & Icon Size Tokens (Tier 1)',
		'| Token Class | Fluid Size (768➔1920) | Line-Height | Weight | Letter-Spacing | Scope |',
		'| :--- | :--- | :---: | :---: | :---: | :--- |',
		...typoRows,
		'',
		'## 4. Spacing, Layout & Transition Shortcuts',
		'- **Spacing Scale**: `0.25..60` = `1px..240px` fluid (`p-6` = 24px, `h-25` = 100px, `sq-10` = 40x40px).',
		'- **Base Spacing**: `.p{,y,x,t,b,l,r}-base`, `.m{,y,x,t,b,l,r}-base`, `.gap{,-x,-y}-base` (20px ➔ 28px@md ➔ 40px@lg).',
		'- **Section Spacing**: `.section-p{,y,x,t,b,l,r}-{100|80|60}`, `.section-m*-{100|80|60}`.',
		'- **Flex Helpers**: `.flex-center`, `.flex-x-center`, `.flex-y-center`, `.flex-column`, `.flex-column-center`, `.flex-column-y-center`, `.flex-between-row`, `.flex-between-center-row`.',
		'- **Position & Ratio**: `.absolute-center`, `.absolute-x-center`, `.absolute-y-center`, `.absolute-full`, `class="img-ratio ratio:pt-[H_W]"`.',
		'- **Fluid & Rem Variants**: `setVw-{prop}-[min/max]` (`w,h,size,p,px,py,m,mt,mb,gap,rounded,text,top,left`), `rem:{util}-[Npx]`, `lg:rem:{util}-[Npx]`.',
		'- **Transitions**: `.transition-{100..1000}`, `.ease-{100..1000}`, `.ease-in-out-{100..1000}`, `.linear-{100..1000}`, `.td-{100..1000}` · Named curves (`300ms`): `.transition-smooth` (card/panel), `.transition-snappy` (btn/tab), `.transition-in-out-cubic` / `.transition-in-out-quart` (complex motion), `.transition-back-out` / `.transition-elastic-out` (popup/icon), `.transition-back-in` (exit), `.transition-{in|out|in-out}-{quad|cubic|quart}`.',
		'',
	].join('\n');

	ensureDir(OUT_DIR);
	const outPath = path.join(OUT_DIR, 'tokens-index.md');
	fs.writeFileSync(outPath, md, 'utf8');
	return outPath;
}

function buildApiIndex() {
	const mixinPath = path.resolve(ROOT, 'src/components/mixin.pug');
	const mixinLines = [];
	if (fs.existsSync(mixinPath)) {
		const content = fs.readFileSync(mixinPath, 'utf8');
		const lines = content.split(/\r?\n/);
		lines.forEach((line, idx) => {
			const m = line.match(/^mixin\s+([A-Za-z0-9_-]+)\s*(\([^)]*\))?/);
			if (m) {
				mixinLines.push(`| \`+${m[1]}${m[2] || '()'}\` | \`mixin.pug:L${idx + 1}\` |`);
			}
		});
	}

	const jsFiles = walkFiles(path.resolve(ROOT, 'src/js'), (name) => name.endsWith('.js'));
	const jsRows = [];
	for (const file of jsFiles) {
		const rel = path.relative(ROOT, file).replace(/\\/g, '/');
		const src = fs.readFileSync(file, 'utf8');
		const exportsSet = new Set();
		const fnRe = /(?:export\s+function\s+|export\s+const\s+|function\s+|const\s+)([A-Za-z0-9_]+)\s*(?:=\s*(?:async\s*)?\([^)]*\)\s*=>|\([^)]*\)\s*\{)/g;
		let m;
		while ((m = fnRe.exec(src)) !== null) {
			if (!['solve', 'warnOnce', 'init', 'parseOptions'].includes(m[1]) && exportsSet.size < 8) {
				exportsSet.add(`\`${m[1]}()\``);
			}
		}
		const dataAttrsSet = new Set();
		const attrRe = /data-[a-z0-9-]+/g;
		let am;
		while ((am = attrRe.exec(src)) !== null) {
			if (!am[0].endsWith('-') && dataAttrsSet.size < 8) {
				dataAttrsSet.add(`\`${am[0]}\``);
			}
		}
		jsRows.push(
			`| \`${rel}\` | ${[...exportsSet].join(', ') || '-'} | ${[...dataAttrsSet].join(', ') || '-'} |`
		);
	}

	const md = [
		'# API & Mixin Index (Auto-generated from `mixin.pug` & `src/js/`)',
		'',
		'> Read this file instead of opening full `mixin.pug` or `src/js/**` files. Re-run `npm run api:index` after adding mixins/helpers.',
		'',
		'## 1. Pug Mixins (`src/components/mixin.pug`)',
		'| Mixin Signature | Location |',
		'| :--- | :--- |',
		...mixinLines,
		'',
		'## 2. JavaScript Runtime & Declarative `data-*` Hooks (`src/js/`)',
		'| File | Functions / Exports | Recognized `data-*` Attributes |',
		'| :--- | :--- | :--- |',
		...jsRows,
		'',
	].join('\n');

	ensureDir(OUT_DIR);
	const outPath = path.join(OUT_DIR, 'api-index.md');
	fs.writeFileSync(outPath, md, 'utf8');
	return outPath;
}

function buildPageMap() {
	const pagesDir = path.resolve(ROOT, 'src/pages');
	const pageFiles = walkFiles(pagesDir, (n) => n.endsWith('.pug'));
	const allComponentPugs = walkFiles(path.resolve(ROOT, 'src/components'), (n) => n.endsWith('.pug'));
	const includedSet = new Set();

	const pageRows = [];
	for (const pFile of pageFiles) {
		const relPage = path.relative(ROOT, pFile).replace(/\\/g, '/');
		const content = fs.readFileSync(pFile, 'utf8');
		const includes = [];
		const incRe = /^\s*include\s+([^\s]+)/gm;
		let m;
		while ((m = incRe.exec(content)) !== null) {
			const rawInc = m[1].trim();
			const resolved = path.resolve(path.dirname(pFile), rawInc.endsWith('.pug') ? rawInc : `${rawInc}.pug`);
			const relInc = path.relative(ROOT, resolved).replace(/\\/g, '/');
			includedSet.add(relInc);
			const sassCandidate = resolved.replace(/\.pug$/, '.sass');
			const hasSass = fs.existsSync(sassCandidate) ? ' (+`.sass`)' : '';
			includes.push(`\`${relInc.replace(/^src\/components\//, '')}\`${hasSass}`);
		}
		pageRows.push(`| \`${relPage}\` | ${includes.join('<br>') || '*(none)*'} |`);
	}

	const moduleOrphans = [];
	for (const cFile of allComponentPugs) {
		const rel = path.relative(ROOT, cFile).replace(/\\/g, '/');
		if (rel.startsWith('src/components/modules/') && !includedSet.has(rel)) {
			moduleOrphans.push(`- \`${rel}\``);
		}
	}

	const md = [
		'# Page & Component Dependency Map (Auto-generated)',
		'',
		'> Shows Page ➔ Section Pug (+ paired SASS) wiring and unreferenced module sections.',
		'',
		'## 1. Pages (`src/pages/*.pug`)',
		'| Page | Included Components (`src/components/...`) |',
		'| :--- | :--- |',
		...pageRows,
		'',
		'## 2. Unreferenced Module Sections (`src/components/modules/**`)',
		...(moduleOrphans.length ? moduleOrphans : ['- *(None — all module sections are included in pages)*']),
		'',
	].join('\n');

	ensureDir(OUT_DIR);
	const outPath = path.join(OUT_DIR, 'page-map.md');
	fs.writeFileSync(outPath, md, 'utf8');
	return outPath;
}

function buildAssetsIndex() {
	const imgDir = path.resolve(ROOT, 'src/assets/img');
	const fontDir = path.resolve(ROOT, 'src/assets/fonts');
	const imgFiles = walkFiles(imgDir);
	const grouped = {};

	for (const f of imgFiles) {
		const relFromImg = path.relative(imgDir, f).replace(/\\/g, '/');
		const dirKey = path.dirname(relFromImg) === '.' ? 'root (`./img/`)' : `\`./img/${path.dirname(relFromImg)}/\``;
		if (!grouped[dirKey]) grouped[dirKey] = [];
		const dims = getImageDimensions(f);
		const dimStr = dims && dims.w && dims.h ? ` (${dims.w}x${dims.h}, \`ratio:pt-[${dims.h}_${dims.w}]\`)` : '';
		grouped[dirKey].push(`\`${path.basename(f)}\`${dimStr}`);
	}

	const imgLines = Object.entries(grouped).map(
		([folder, items]) => `- **${folder}** (${items.length}): ${items.slice(0, 25).join(', ')}${items.length > 25 ? ` ... (+${items.length - 25} more)` : ''}`
	);

	const fontFiles = walkFiles(fontDir).map((f) => `\`${path.relative(fontDir, f).replace(/\\/g, '/')}\``);

	const md = [
		'# Assets Index (Auto-generated from `src/assets/`)',
		'',
		'> Allows looking up image filenames, exact aspect ratios (`ratio:pt-[H_W]`), and fonts without scanning `src/assets/`.',
		'',
		'## 1. Images (`src/assets/img/`)',
		...(imgLines.length ? imgLines : ['- *(No images found)*']),
		'',
		'## 2. Fonts (`src/assets/fonts/`)',
		fontFiles.length ? `- ${fontFiles.join(', ')}` : '- *(No local fonts found)*',
		'',
	].join('\n');

	ensureDir(OUT_DIR);
	const outPath = path.join(OUT_DIR, 'assets-index.md');
	fs.writeFileSync(outPath, md, 'utf8');
	return outPath;
}

function run(args = process.argv.slice(2)) {
	const flags = new Set(args);
	const runAll =
		flags.size === 0 ||
		flags.has('--all') ||
		(!flags.has('--tokens') && !flags.has('--api') && !flags.has('--pages') && !flags.has('--assets'));

	const generated = [];
	if (runAll || flags.has('--tokens')) generated.push(buildTokensIndex());
	if (runAll || flags.has('--api')) generated.push(buildApiIndex());
	if (runAll || flags.has('--pages')) generated.push(buildPageMap());
	if (runAll || flags.has('--assets')) generated.push(buildAssetsIndex());

	for (const p of generated) {
		console.log(`✅ Indexed: ${path.relative(ROOT, p).replace(/\\/g, '/')}`);
	}
	return generated;
}

if (require.main === module) {
	run();
}

module.exports = { run, buildTokensIndex, buildApiIndex, buildPageMap, buildAssetsIndex };
