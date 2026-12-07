const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { callGemini } = require('./geminiHelper');
const {
	VALID_PATTERNS,
	toKebabCase,
	parseCompactSpec,
	inferPattern,
	buildPatternFiles,
} = require('./scaffoldPatterns');

function parseArgs(argv) {
	const opts = {
		module: 'Home',
		section: '',
		page: 'index.pug',
		key: '',
		pattern: 'auto',
		spec: '',
		batch: '',
		ratio: '',
		cols: 3,
		force: false,
		dryRun: false,
		ai: false,
	};
	const positional = [];
	for (const arg of argv) {
		if (arg.startsWith('--module=')) opts.module = arg.slice(9).trim();
		else if (arg.startsWith('--section=')) opts.section = arg.slice(10).trim();
		else if (arg.startsWith('--page=')) opts.page = arg.slice(7).trim();
		else if (arg.startsWith('--key=')) opts.key = arg.slice(6).trim();
		else if (arg.startsWith('--pattern=')) opts.pattern = arg.slice(10).trim();
		else if (arg.startsWith('--spec=')) opts.spec = arg.slice(7).trim();
		else if (arg.startsWith('--batch=')) opts.batch = arg.slice(8).trim();
		else if (arg.startsWith('--ratio=')) opts.ratio = arg.slice(8).trim();
		else if (arg.startsWith('--cols=')) opts.cols = Number(arg.slice(7).trim()) || 3;
		else if (arg === '--force') opts.force = true;
		else if (arg === '--dry-run') opts.dryRun = true;
		else if (arg === '--ai') opts.ai = true;
		else if (!arg.startsWith('--')) positional.push(arg.trim());
	}
	if (!opts.section && positional.length === 1) {
		opts.section = positional[0];
	} else if (!opts.section && positional.length >= 2) {
		opts.module = positional[0];
		opts.section = positional[1];
		if (positional[2]) opts.page = positional[2];
	}
	if (!opts.page.endsWith('.pug')) opts.page += '.pug';
	return opts;
}

function findLatestCacheDir(preferredKey) {
	const roots = [
		path.resolve(process.cwd(), '.cache/figma'),
		path.resolve(process.cwd(), '.agent/cache/figma'),
	];
	for (const root of roots) {
		if (!fs.existsSync(root)) continue;
		if (preferredKey) {
			const exact = path.join(root, preferredKey);
			if (fs.existsSync(exact)) return exact;
		}
		const dirs = fs
			.readdirSync(root)
			.map((name) => {
				const full = path.join(root, name);
				const stat = fs.statSync(full);
				return stat.isDirectory() ? { name, full, mtime: stat.mtimeMs } : null;
			})
			.filter(Boolean)
			.sort((a, b) => b.mtime - a.mtime);
		if (dirs.length > 0) return dirs[0].full;
	}
	return null;
}

function extractLocalFigmaImages(sectionName = '') {
	const figmaImgDir = path.resolve(process.cwd(), 'src/assets/img/figma');
	if (!fs.existsSync(figmaImgDir)) return [];
	const collect = (dir, prefix = 'figma') => {
		const results = [];
		for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
			if (entry.isDirectory()) {
				results.push(...collect(path.join(dir, entry.name), `${prefix}/${entry.name}`));
			} else if (entry.isFile() && /\.(png|jpe?g|webp|svg|avif)$/i.test(entry.name)) {
				results.push(`${prefix}/${entry.name}`);
			}
		}
		return results;
	};
	if (sectionName) {
		const sectionSlug = toKebabCase(sectionName);
		const sectionDir = path.join(figmaImgDir, sectionSlug);
		if (fs.existsSync(sectionDir)) {
			const scoped = collect(sectionDir, `figma/${sectionSlug}`);
			if (scoped.length > 0) return scoped.slice(0, 12);
		}
	}
	return collect(figmaImgDir).slice(0, 12);
}

function ensurePageInclude(pageFile, moduleName, sectionName, dryRun = false) {
	const pagePath = path.resolve(process.cwd(), 'src/pages', pageFile);
	const includeLine = `include ../components/modules/${moduleName}/${sectionName}/${sectionName}`;
	if (!fs.existsSync(pagePath)) {
		const initialPage = `extends ./_layout/_default.pug

block var
\t- var title = '${moduleName}'
\t- var bodyClass = '${toKebabCase(moduleName)}-page'

block main
\t${includeLine}
`;
		if (!dryRun) fs.writeFileSync(pagePath, initialPage, 'utf8');
		return { pagePath, added: true };
	}

	const content = fs.readFileSync(pagePath, 'utf8');
	if (content.includes(includeLine)) {
		return { pagePath, added: false };
	}

	const lines = content.split(/\r?\n/);
	while (lines.length > 0 && lines[lines.length - 1].trim() === '') {
		lines.pop();
	}
	if (!lines.some((l) => l.trim() === 'block main')) {
		lines.push('block main');
	}
	lines.push(`\t${includeLine}`, '');
	if (!dryRun) fs.writeFileSync(pagePath, lines.join('\n'), 'utf8');
	return { pagePath, added: true };
}

function scaffoldSection(rawOpts) {
	const opts = {
		module: 'Home',
		page: 'index.pug',
		pattern: 'auto',
		cols: 3,
		force: false,
		dryRun: false,
		...rawOpts,
	};
	if (!opts.page.endsWith('.pug')) opts.page += '.pug';
	if (!opts.section) {
		throw new Error('Missing section name');
	}

	const cacheDir = findLatestCacheDir(opts.key);
	const specData = parseCompactSpec(cacheDir);
	const images = Array.isArray(opts.images) && opts.images.length > 0
		? opts.images
		: specData.images.length > 0
			? specData.images
			: extractLocalFigmaImages(opts.section);

	const pattern = inferPattern(opts.section, specData, opts.pattern);
	const { pug, sass } = buildPatternFiles({
		sectionName: opts.section,
		pattern,
		images,
		ratio: opts.ratio || (specData.ratios && specData.ratios[0]) || '',
		subtitle: opts.subtitle,
		title: opts.title || opts.section,
		desc: opts.desc,
		ctaText: opts.ctaText,
		cols: opts.cols || 3,
		items: Array.isArray(opts.items) ? opts.items : [],
		cacheKey: cacheDir ? path.basename(cacheDir) : 'local',
	});

	const sectionDir = path.resolve(
		process.cwd(),
		'src/components/modules',
		opts.module,
		opts.section
	);
	const pugPath = path.join(sectionDir, `${opts.section}.pug`);
	const sassPath = path.join(sectionDir, `${opts.section}.sass`);
	const createdFiles = [];

	if (!opts.dryRun) {
		fs.mkdirSync(sectionDir, { recursive: true });
		if (!fs.existsSync(pugPath) || opts.force) {
			fs.writeFileSync(pugPath, pug, 'utf8');
			createdFiles.push(path.relative(process.cwd(), pugPath));
		}
		if (!fs.existsSync(sassPath) || opts.force) {
			fs.writeFileSync(sassPath, sass, 'utf8');
			createdFiles.push(path.relative(process.cwd(), sassPath));
		}
	} else {
		createdFiles.push(
			path.relative(process.cwd(), pugPath),
			path.relative(process.cwd(), sassPath)
		);
	}

	const includeRes = ensurePageInclude(opts.page, opts.module, opts.section, opts.dryRun);
	return {
		module: opts.module,
		section: opts.section,
		page: opts.page,
		pattern,
		imageCount: images.length,
		includeAdded: includeRes.added,
		createdFiles,
		dryRun: Boolean(opts.dryRun),
	};
}

function runBatchScaffold(blueprint, baseOpts = {}) {
	const results = [];
	const sections = Array.isArray(blueprint.sections) ? blueprint.sections : [blueprint];
	for (const sec of sections) {
		const merged = {
			module: blueprint.module || baseOpts.module || 'Home',
			page: blueprint.page || baseOpts.page || 'index.pug',
			key: sec.key || blueprint.key || baseOpts.key || '',
			force: baseOpts.force ?? blueprint.force ?? false,
			dryRun: baseOpts.dryRun ?? false,
			...sec,
		};
		results.push(scaffoldSection(merged));
	}
	return results;
}

function readSnippetSafe(relPath, maxChars = 2500) {
	const full = path.resolve(process.cwd(), relPath);
	if (!fs.existsSync(full)) return '';
	return fs.readFileSync(full, 'utf8').slice(0, maxChars);
}

function parseAiJsonBlock(rawText) {
	const cleaned = String(rawText || '')
		.replace(/^```(?:json)?\s*/i, '')
		.replace(/\s*```$/i, '')
		.trim();
	const start = cleaned.indexOf('{');
	const end = cleaned.lastIndexOf('}');
	if (start === -1 || end <= start) return null;
	try {
		const parsed = JSON.parse(cleaned.slice(start, end + 1));
		if (typeof parsed.pug === 'string' && typeof parsed.sass === 'string' && parsed.pug.trim() && parsed.sass.trim()) {
			return { pug: parsed.pug, sass: parsed.sass };
		}
	} catch {
		return null;
	}
	return null;
}

async function enhanceSectionWithAi(res, keyHint = '') {
	if (!res || res.dryRun) return { enhanced: false, reason: 'dry-run' };
	const sectionDir = path.resolve(process.cwd(), 'src/components/modules', res.module, res.section);
	const pugPath = path.join(sectionDir, `${res.section}.pug`);
	const sassPath = path.join(sectionDir, `${res.section}.sass`);
	if (!fs.existsSync(pugPath) || !fs.existsSync(sassPath)) {
		return { enhanced: false, reason: 'missing scaffold files' };
	}

	const currentPug = fs.readFileSync(pugPath, 'utf8');
	const currentSass = fs.readFileSync(sassPath, 'utf8');
	const tokensSnippet = readSnippetSafe('.cache/context/tokens-index.md', 2500);
	const cacheDir = findLatestCacheDir(keyHint);
	let figmaSnippet = '';
	if (cacheDir) {
		const mdCandidate = path.join(cacheDir, 'compact.md');
		const jsonCandidate = path.join(cacheDir, 'compact.json');
		if (fs.existsSync(mdCandidate)) figmaSnippet = fs.readFileSync(mdCandidate, 'utf8').slice(0, 3500);
		else if (fs.existsSync(jsonCandidate)) figmaSnippet = fs.readFileSync(jsonCandidate, 'utf8').slice(0, 3500);
	}

	const prompt = [
		'Refine this Suocer-Pug section draft into clean production Pug + indented SASS.',
		'STRICT RULES:',
		'1) Use Tabs (\\t) indentation in both Pug and SASS.',
		'2) ZERO Tailwind utility classes in .pug (put all @apply in .sass).',
		'3) Use 4-tier semantic BEM: section.section-[name] > .block-* > .item-* > .sub-item-*.',
		'4) Responsive variants (md:, lg:, xl:, 2xl:) MUST use rem: (e.g. lg:rem:mt-[30px]).',
		'5) Media MUST use .img-ratio.ratio:pt-[H_W] + +PugImg(...). Never use href="#!".',
		'Return ONLY valid JSON: {"pug":"...","sass":"..."} with no markdown prose.',
		tokensSnippet ? `\n[TOKENS]\n${tokensSnippet}` : '',
		figmaSnippet ? `\n[FIGMA COMPACT]\n${figmaSnippet}` : '',
		`\n[CURRENT PUG]\n${currentPug}\n[CURRENT SASS]\n${currentSass}`,
	].join('\n');

	const aiRes = await callGemini({ prompt, maxOutputTokens: 1600 });
	if (!aiRes.ok) {
		return { enhanced: false, reason: aiRes.reason };
	}
	const draft = parseAiJsonBlock(aiRes.text);
	if (!draft) {
		return { enhanced: false, reason: `Invalid JSON from ${aiRes.model}` };
	}

	fs.writeFileSync(pugPath, draft.pug, 'utf8');
	fs.writeFileSync(sassPath, draft.sass, 'utf8');
	const lint = spawnSync('python', ['.agent/scripts/lint_ui_rules.py', pugPath, sassPath], {
		stdio: 'pipe',
		shell: false,
	});
	if (lint.status !== 0) {
		// Revert to deterministic scaffold if AI draft violates UI rules
		fs.writeFileSync(pugPath, currentPug, 'utf8');
		fs.writeFileSync(sassPath, currentSass, 'utf8');
		return { enhanced: false, reason: `${aiRes.model} draft failed lint_ui_rules.py (reverted to clean scaffold)` };
	}
	return { enhanced: true, model: aiRes.model };
}

async function main() {
	const opts = parseArgs(process.argv.slice(2));
	const specFile = opts.batch || opts.spec;

	if (specFile) {
		const fullSpecPath = path.resolve(process.cwd(), specFile);
		if (!fs.existsSync(fullSpecPath)) {
			console.error(`❌ Blueprint not found: ${specFile}`);
			process.exit(1);
		}
		const blueprint = JSON.parse(fs.readFileSync(fullSpecPath, 'utf8'));
		const results = runBatchScaffold(blueprint, opts);
		if (opts.ai && !opts.dryRun) {
			const aiResults = await Promise.all(results.map((r) => enhanceSectionWithAi(r, opts.key)));
			results.forEach((r, idx) => {
				r.ai = aiResults[idx];
			});
		}
		for (const res of results) {
			const tag = res.dryRun ? '[DRY-RUN] ' : '';
			console.log(
				`✅ ${tag}${res.module}/${res.section} (pattern: ${res.pattern}, assets: ${res.imageCount}, include ${res.page}: ${
					res.includeAdded ? 'added' : 'kept'
				})`
			);
			if (res.createdFiles.length > 0) console.log(`   Files: ${res.createdFiles.join(', ')}`);
			if (res.ai) {
				console.log(
					res.ai.enhanced ? `   🤖 AI Draft: ${res.ai.model}` : `   ⚠ AI Fallback: ${res.ai.reason}`
				);
			}
		}
		return;
	}

	if (!opts.section) {
		console.log(
			`Usage: npm run figma:scaffold -- --module=Home --section=HomeProducts [--pattern=${VALID_PATTERNS.join('|')}|auto] [--page=index.pug] [--key=<cacheKey>] [--spec=blueprint.json] [--ai] [--dry-run]`
		);
		process.exit(1);
	}

	const res = scaffoldSection(opts);
	const tag = res.dryRun ? '[DRY-RUN] ' : '';
	console.log(
		`✅ ${tag}Scaffolded ${res.module}/${res.section} (pattern: ${res.pattern}, ${res.imageCount} Figma asset(s), include in ${res.page}: ${
			res.includeAdded ? 'added' : 'already present'
		})`
	);
	if (res.createdFiles.length > 0) {
		console.log(`   Files: ${res.createdFiles.join(', ')}`);
	}
	if (opts.ai && !opts.dryRun) {
		const ai = await enhanceSectionWithAi(res, opts.key);
		console.log(ai.enhanced ? `   🤖 AI Draft: ${ai.model}` : `   ⚠ AI Fallback: ${ai.reason}`);
	}
}

if (require.main === module) {
	main();
}

module.exports = {
	parseArgs,
	findLatestCacheDir,
	scaffoldSection,
	runBatchScaffold,
};
