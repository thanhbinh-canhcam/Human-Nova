const fs = require('fs');
const path = require('path');
const cheerio = require('cheerio');
const pug = require('pug');

const ROOT = process.cwd();

function walkFiles(dir, extSet = null, results = []) {
	if (!fs.existsSync(dir)) return results;
	for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
		if (entry.name === 'node_modules' || entry.name === '.git') continue;
		const full = path.join(dir, entry.name);
		if (entry.isDirectory()) {
			walkFiles(full, extSet, results);
		} else if (!extSet || extSet.has(path.extname(entry.name).toLowerCase())) {
			results.push(full);
		}
	}
	return results;
}

function resolveLocalAsset(distDir, htmlFile, rawUrl) {
	const clean = (rawUrl || '').trim().split('#')[0].split('?')[0];
	if (!clean || /^(https?:|data:|blob:|\/\/|#)/i.test(clean)) return null;
	if (clean.startsWith('/')) return path.join(distDir, clean.slice(1));
	return path.resolve(path.dirname(htmlFile), clean);
}

function runQaHtml() {
	const distDir = path.resolve(ROOT, 'dist');
	const htmlFiles = walkFiles(distDir, new Set(['.html']));
	if (htmlFiles.length === 0) {
		console.log('⚠️ No HTML files found in dist/. Run `npm run build` first.');
		return;
	}

	let errorCount = 0;
	let warnCount = 0;

	for (const file of htmlFiles) {
		const rel = path.relative(ROOT, file).replace(/\\/g, '/');
		const $ = cheerio.load(fs.readFileSync(file, 'utf8'));
		const issues = [];
		const warnings = [];

		// 1. Broken local img / source assets & missing alt
		$('img').each((_, el) => {
			const src = $(el).attr('src') || $(el).attr('data-src') || '';
			if (!src) {
				issues.push('<img> missing src/data-src');
			} else {
				const resolved = resolveLocalAsset(distDir, file, src);
				if (resolved && !fs.existsSync(resolved)) {
					issues.push(`Broken <img> path: ${src}`);
				}
			}
			if ($(el).attr('alt') === undefined) {
				warnings.push(`<img> missing alt: ${src || '(no src)'}`);
			}
		});

		// 2. Duplicate IDs
		const idCounts = new Map();
		$('[id]').each((_, el) => {
			const id = $(el).attr('id');
			if (id) idCounts.set(id, (idCounts.get(id) || 0) + 1);
		});
		for (const [id, count] of idCounts.entries()) {
			if (count > 1) issues.push(`Duplicate id="${id}" (${count}x)`);
		}

		// 3. Invalid href="#!"
		$('a[href="#!"]').each(() => {
			issues.push('Found unsafe href="#!" (use href="#")');
		});

		errorCount += issues.length;
		warnCount += warnings.length;
		if (issues.length || warnings.length) {
			console.log(`\n📄 ${rel}`);
			issues.forEach((m) => console.log(`  ❌ ${m}`));
			warnings.slice(0, 5).forEach((m) => console.log(`  ⚠️ ${m}`));
			if (warnings.length > 5) console.log(`  ⚠️ ...and ${warnings.length - 5} more alt warning(s)`);
		}
	}

	console.log(`\n📊 QA HTML Summary: ${htmlFiles.length} file(s), ${errorCount} error(s), ${warnCount} warning(s).`);
	if (errorCount > 0) process.exit(1);
}

function runAssetsAudit(args) {
	const maxArg = args.find((a) => a.startsWith('--max-kb='));
	const maxKb = maxArg ? Number(maxArg.split('=')[1]) || 300 : 300;
	const assetExts = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg']);
	const dirs = ['src/img', 'src/assets', 'src/components'].map((d) => path.resolve(ROOT, d));
	const files = dirs.flatMap((d) => walkFiles(d, assetExts));

	const heavy = [];
	const badSvgs = [];
	let totalBytes = 0;

	for (const file of files) {
		const rel = path.relative(ROOT, file).replace(/\\/g, '/');
		const size = fs.statSync(file).size;
		totalBytes += size;
		const ext = path.extname(file).toLowerCase();

		if (ext !== '.svg' && size > maxKb * 1024) {
			heavy.push({ rel, kb: (size / 1024).toFixed(1) });
		}
		if (ext === '.svg') {
			const head = fs.readFileSync(file, 'utf8').slice(0, 500);
			const svgTag = (head.match(/<svg\b[^>]*>/i) || [''])[0];
			if (svgTag && /\b(width|height)=["']\d+/.test(svgTag) && !/\bviewBox=/i.test(svgTag)) {
				badSvgs.push(rel);
			}
		}
	}

	heavy.sort((a, b) => Number(b.kb) - Number(a.kb));
	console.log(`📊 Assets Audit: ${files.length} file(s), total ${(totalBytes / (1024 * 1024)).toFixed(2)} MB (limit: ${maxKb} KB)`);
	if (heavy.length) {
		console.log(`\n⚠️ Heavy raster images (> ${maxKb} KB):`);
		heavy.forEach((f) => console.log(`  - ${f.rel} (${f.kb} KB)`));
	}
	if (badSvgs.length) {
		console.log('\n⚠️ SVGs with fixed width/height & missing viewBox:');
		badSvgs.forEach((rel) => console.log(`  - ${rel}`));
	}
	if (!heavy.length && !badSvgs.length) {
		console.log('✅ All scanned images and SVGs look clean.');
	}
}

function runPugHtml(args) {
	const query = args.find((a) => !a.startsWith('--'));
	if (!query) {
		console.log('Usage: npm run pug:html -- <ComponentOrPageName>');
		process.exit(1);
	}

	const allPugs = [
		...walkFiles(path.resolve(ROOT, 'src/components'), new Set(['.pug'])),
		...walkFiles(path.resolve(ROOT, 'src/pages'), new Set(['.pug'])),
	];
	const q = query.toLowerCase();
	const matches = allPugs.filter((f) => f.toLowerCase().includes(q));
	if (matches.length === 0) {
		console.error(`❌ No .pug file matched "${query}".`);
		process.exit(1);
	}

	const exact = matches.find((f) => path.basename(f, '.pug').toLowerCase() === q);
	const target = exact || matches[0];
	if (!exact && matches.length > 1) {
		console.log(`ℹ️ Multiple matches found, using first: ${path.relative(ROOT, target)}`);
	}

	const basedir = path.resolve(ROOT, 'src');
	let html = '';
	try {
		html = pug.renderFile(target, { basedir, pretty: '\t' });
	} catch {
		const raw = `include /components/mixin.pug\n${fs.readFileSync(target, 'utf8')}`;
		html = pug.render(raw, { filename: target, basedir, pretty: '\t' });
	}

	const outDir = path.resolve(ROOT, '.cache/wp-html');
	fs.mkdirSync(outDir, { recursive: true });
	const outFile = path.join(outDir, `${path.basename(target, '.pug')}.html`);
	fs.writeFileSync(outFile, `${html.trim()}\n`, 'utf8');

	console.log(`✅ Compiled ${path.relative(ROOT, target).replace(/\\/g, '/')} ➔ ${path.relative(ROOT, outFile).replace(/\\/g, '/')}\n`);
	console.log(html.trim());
}

function main() {
	const args = process.argv.slice(2);
	const mode = args[0];
	if (mode === '--qa-html') runQaHtml();
	else if (mode === '--assets-audit') runAssetsAudit(args.slice(1));
	else if (mode === '--pug-html') runPugHtml(args.slice(1));
	else console.log('Usage: node cli/scripts/wpToolkit.js (--qa-html | --assets-audit | --pug-html <name>)');
}

if (require.main === module) main();
