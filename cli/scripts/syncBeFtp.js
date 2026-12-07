const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const http = require('http');
const https = require('https');
const { execFileSync } = require('child_process');

const ROOT = process.cwd();
const BE_ROOT = path.resolve(ROOT, '../BE');
const CACHE_BE_DIR = path.resolve(ROOT, '.cache/be');
const PHP_CACHE_FILE = path.join(CACHE_BE_DIR, 'php-config.json');
const PULL_MANIFEST_FILE = path.join(CACHE_BE_DIR, 'last-pull.json');
const BE_CFG_CACHE_FILE = path.join(CACHE_BE_DIR, 'config.json');

const SKIP_DIRS = new Set(['node_modules', '.git', 'vendor', 'cache', 'backups', 'uploads', '.cache']);
const CODE_EXTS = new Set(['.php', '.css', '.js', '.json', '.txt', '.md', '.htaccess', '.ini', '.yml', '.yaml', '.svg']);

function ensureDir(dir) {
	if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

function readJsonSafe(filePath, fallback = null) {
	try {
		if (!fs.existsSync(filePath)) return fallback;
		return JSON.parse(fs.readFileSync(filePath, 'utf8'));
	} catch {
		return fallback;
	}
}

function writeJsonSafe(filePath, data) {
	ensureDir(path.dirname(filePath));
	fs.writeFileSync(filePath, JSON.stringify(data, null, '\t'), 'utf8');
}

function getArgValue(args, flag) {
	const eq = args.find((a) => a.startsWith(`${flag}=`));
	if (eq) return eq.slice(flag.length + 1);
	const idx = args.indexOf(flag);
	if (idx !== -1 && args[idx + 1] && !args[idx + 1].startsWith('--')) return args[idx + 1];
	return null;
}

function loadFtpConfig() {
	const ftpCfgPath = path.resolve(ROOT, 'config-ftp.json');
	if (!fs.existsSync(ftpCfgPath)) {
		throw new Error('config-ftp.json not found in workspace root.');
	}
	const cfg = JSON.parse(fs.readFileSync(ftpCfgPath, 'utf8'));
	const conn = cfg.connection || cfg.ftp;
	if (!conn || !conn.host || !conn.user) {
		throw new Error('config-ftp.json is missing connection/ftp credentials.');
	}

	let basePath = cfg.deployment && cfg.deployment.basePath;
	if (!basePath && cfg.deployment && cfg.deployment.mappings) {
		const sample = cfg.deployment.mappings.all || cfg.deployment.mappings.styles || Object.values(cfg.deployment.mappings)[0];
		if (sample && sample.remotePath) {
			basePath = sample.remotePath.replace(/\/?(dist|assets)\/?$/i, '') || '/';
		}
	}
	return { cfg, conn, basePath: basePath || '/' };
}

async function openFtpClient(conn) {
	const ftp = require('basic-ftp');
	const client = new ftp.Client();
	client.ftp.verbose = false;
	await client.access({
		host: conn.host,
		port: conn.port || 21,
		user: conn.user,
		password: conn.password,
		secure: conn.secure || false,
	});
	return client;
}

function walkFiles(dir, extFilter = null, results = []) {
	if (!fs.existsSync(dir)) return results;
	for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
		if (SKIP_DIRS.has(entry.name)) continue;
		const full = path.join(dir, entry.name);
		if (entry.isDirectory()) {
			walkFiles(full, extFilter, results);
		} else if (!extFilter || extFilter(entry.name)) {
			results.push(full);
		}
	}
	return results;
}

function extractPugTokens(pugContent) {
	const classes = new Set();
	const dataAttrs = new Set();
	const lines = pugContent.split(/\r?\n/);

	for (const rawLine of lines) {
		const line = rawLine.trim();
		if (!line || line.startsWith('//') || line.startsWith('-')) continue;
		const head = line.split('(')[0].split(' ')[0];
		const clsMatches = head.match(/\.[a-zA-Z0-9_-]+/g) || [];
		for (const c of clsMatches) {
			const clean = c.slice(1);
			if (clean.length > 2 && !['container', 'row', 'group', 'swiper', 'swiper-wrapper', 'swiper-slide'].includes(clean)) {
				classes.add(clean);
			}
		}
		const attrMatches = line.match(/data-[a-z0-9-]+/g) || [];
		for (const a of attrMatches) dataAttrs.add(a);
	}
	return { classes: [...classes], dataAttrs: [...dataAttrs] };
}

function extractPhpTokens(phpContent) {
	const classes = new Set();
	const dataAttrs = new Set();
	const classAttrRe = /class=["']([^"']+)["']/g;
	let m;
	while ((m = classAttrRe.exec(phpContent)) !== null) {
		m[1]
			.split(/\s+/)
			.map((s) => s.trim())
			.filter(Boolean)
			.forEach((c) => classes.add(c));
	}
	const attrMatches = phpContent.match(/data-[a-z0-9-]+/g) || [];
	for (const a of attrMatches) dataAttrs.add(a);
	return { classes, dataAttrs };
}

function findFePugFiles(query = '') {
	const allPugs = [
		...walkFiles(path.resolve(ROOT, 'src/components'), (n) => n.endsWith('.pug')),
		...walkFiles(path.resolve(ROOT, 'src/pages'), (n) => n.endsWith('.pug')),
	];
	if (!query) return allPugs;
	const q = query.toLowerCase();
	return allPugs.filter((f) => f.toLowerCase().includes(q));
}

function mapFeToBeCandidates(pugFile, bePhpFiles) {
	const rel = path.relative(ROOT, pugFile).replace(/\\/g, '/');
	const base = path.basename(pugFile, '.pug').toLowerCase();
	const pugSrc = fs.readFileSync(pugFile, 'utf8');
	const { classes } = extractPugTokens(pugSrc);
	const sectionClass = classes.find((c) => c.startsWith('section-') || c.startsWith('block-'));

	const scored = [];
	for (const phpFile of bePhpFiles) {
		const relBe = path.relative(BE_ROOT, phpFile).replace(/\\/g, '/');
		const phpBase = path.basename(phpFile, '.php').toLowerCase();
		let score = 0;

		if (base === 'header' && relBe.toLowerCase().includes('header')) score += 5;
		if (base === 'footer' && relBe.toLowerCase().includes('footer')) score += 5;
		if (phpBase.includes(base) || base.includes(phpBase.replace(/^section-|^template-/, ''))) score += 4;

		const phpSrc = fs.readFileSync(phpFile, 'utf8');
		if (sectionClass && phpSrc.includes(sectionClass)) score += 10;
		for (const c of classes.slice(0, 10)) {
			if (phpSrc.includes(c)) score += 1;
		}
		if (score >= 3) scored.push({ phpFile, relBe, score });
	}

	scored.sort((a, b) => b.score - a.score);
	return { relFe: rel, matches: scored.slice(0, 3), tokens: extractPugTokens(pugSrc) };
}

function runMap(query) {
	if (!fs.existsSync(BE_ROOT)) {
		console.log('ℹ️ SKIP: Sibling ../BE directory not found. Run "npm run be:pull" first if BE exists on hosting.');
		return [];
	}
	const bePhpFiles = walkFiles(BE_ROOT, (n) => n.endsWith('.php'));
	const fePugs = findFePugFiles(query);
	const results = [];
	console.log(`▶ Mapping ${fePugs.length} FE Pug file(s) against ${bePhpFiles.length} PHP file(s) in ../BE:`);
	for (const pug of fePugs) {
		const mapped = mapFeToBeCandidates(pug, bePhpFiles);
		results.push(mapped);
		const top = mapped.matches.map((m) => `../BE/${m.relBe} (score:${m.score})`).join(', ') || 'No direct match';
		console.log(`  - ${mapped.relFe} ➔ ${top}`);
	}
	return results;
}

function runDiff(query) {
	if (!fs.existsSync(BE_ROOT)) {
		console.log('ℹ️ SKIP: Sibling ../BE directory not found. Nothing to diff.');
		return;
	}
	const bePhpFiles = walkFiles(BE_ROOT, (n) => n.endsWith('.php'));
	const fePugs = findFePugFiles(query);
	let diffCount = 0;

	for (const pug of fePugs) {
		const mapped = mapFeToBeCandidates(pug, bePhpFiles);
		if (!mapped.matches.length) continue;
		const best = mapped.matches[0];
		const phpSrc = fs.readFileSync(best.phpFile, 'utf8');
		const phpTokens = extractPhpTokens(phpSrc);

		const missingClasses = mapped.tokens.classes.filter((c) => !phpTokens.classes.has(c) && !phpSrc.includes(c));
		const missingData = mapped.tokens.dataAttrs.filter((d) => !phpTokens.dataAttrs.has(d) && !phpSrc.includes(d));

		if (missingClasses.length || missingData.length) {
			diffCount++;
			console.log(`\n⚠️ Drift detected: ${mapped.relFe} ↔ ../BE/${best.relBe}`);
			if (missingClasses.length) console.log(`  - Missing classes in BE: ${missingClasses.join(', ')}`);
			if (missingData.length) console.log(`  - Missing data-* in BE: ${missingData.join(', ')}`);
		} else {
			console.log(`✅ Parity OK: ${mapped.relFe} ↔ ../BE/${best.relBe}`);
		}
	}
	if (diffCount === 0) console.log('\n✅ All matched FE ↔ BE templates are in sync.');
}

function resolveSiteUrl(args, cfg) {
	const argUrl = getArgValue(args, '--url');
	const cached = readJsonSafe(BE_CFG_CACHE_FILE, {});
	let raw = argUrl || process.env.BE_SITE_URL || cfg.siteUrl || cfg.url || cfg.domain || (cfg.deployment && (cfg.deployment.siteUrl || cfg.deployment.url)) || cached.siteUrl;
	if (!raw) return null;

	raw = raw.trim().replace(/\/+$/, '');
	if (!/^https?:\/\//i.test(raw)) raw = `https://${raw}`;
	if (argUrl && raw !== cached.siteUrl) {
		writeJsonSafe(BE_CFG_CACHE_FILE, { ...cached, siteUrl: raw });
	}
	return raw;
}

function deriveProbeUrl(siteUrl, basePath, probeName, token) {
	const normBase = (basePath || '/').replace(/\\/g, '/');
	let webPath = '';
	const wpIdx = normBase.toLowerCase().indexOf('/wp-content/');
	if (wpIdx !== -1) {
		webPath = normBase.slice(wpIdx);
	} else {
		const rootMatch = normBase.match(/\/(?:public_html|www|htdocs|httpdocs)(\/.*)?$/i);
		webPath = rootMatch ? (rootMatch[1] || '') : (normBase === '/' ? '' : normBase);
	}
	webPath = webPath.replace(/\/+$/, '');
	return `${siteUrl}${webPath}/${probeName}?token=${encodeURIComponent(token)}`;
}

function fetchJson(targetUrl, redirectsLeft = 3) {
	return new Promise((resolve, reject) => {
		const lib = targetUrl.startsWith('https://') ? https : http;
		const req = lib.get(targetUrl, { timeout: 15000 }, (res) => {
			if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && redirectsLeft > 0) {
				const nextUrl = new URL(res.headers.location, targetUrl).toString();
				res.resume();
				return resolve(fetchJson(nextUrl, redirectsLeft - 1));
			}
			let body = '';
			res.on('data', (chunk) => { body += chunk; });
			res.on('end', () => {
				if (res.statusCode < 200 || res.statusCode >= 300) {
					return reject(new Error(`HTTP ${res.statusCode}: ${body.slice(0, 200)}`));
				}
				try {
					resolve(JSON.parse(body));
				} catch {
					reject(new Error(`Invalid JSON from probe: ${body.slice(0, 200)}`));
				}
			});
		});
		req.on('timeout', () => req.destroy(new Error('HTTP probe timed out (15s).')));
		req.on('error', reject);
	});
}

function getLocalPhpVersion() {
	try {
		const out = execFileSync('php', ['-r', 'echo PHP_VERSION;'], { encoding: 'utf8', stdio: 'pipe' }).trim();
		return out || null;
	} catch {
		return null;
	}
}

async function runPhpCheck(args) {
	const { cfg, conn, basePath } = loadFtpConfig();
	const siteUrl = resolveSiteUrl(args, cfg);
	if (!siteUrl) {
		console.error('❌ Missing hosting site URL for HTTP PHP probe.');
		console.log('   Run once with: npm run be:php-check -- --url https://your-domain.com');
		console.log('   (URL will be cached in .cache/be/config.json for future runs.)');
		process.exit(1);
	}

	const token = crypto.randomBytes(16).toString('hex');
	const probeName = `_suocer_php_probe_${token.slice(0, 8)}.php`;
	const localProbe = path.join(CACHE_BE_DIR, probeName);
	const remoteProbe = path.posix.join(basePath, probeName);
	const probeUrl = deriveProbeUrl(siteUrl, basePath, probeName, token);

	const probePhp = [
		'<?php',
		"@header('Content-Type: application/json; charset=utf-8');",
		`$expected = '${token}';`,
		"$given = isset($_GET['token']) ? (string)$_GET['token'] : '';",
		"if (!function_exists('hash_equals') ? $expected !== $given : !hash_equals($expected, $given)) {",
		"\thttp_response_code(403);",
		"\techo json_encode(['error' => 'Forbidden']);",
		"\texit;",
		'}',
		"$exts = ['curl','mbstring','gd','imagick','mysqli','pdo_mysql','zip','intl','json','xml','fileinfo','exif','openssl'];",
		'$loaded = [];',
		'foreach ($exts as $e) { $loaded[$e] = extension_loaded($e); }',
		'$wpVer = null;',
		'$dir = __DIR__;',
		'for ($i = 0; $i < 6; $i++) {',
		"\t$verFile = $dir . '/wp-includes/version.php';",
		"\tif (file_exists($verFile)) {",
		"\t\t$wp_version = null;",
		"\t\tinclude $verFile;",
		"\t\t$wpVer = $wp_version;",
		"\t\tbreak;",
		"\t}",
		"\t$dir = dirname($dir);",
		'}',
		"$opcache = function_exists('opcache_get_status') ? @opcache_get_status(false) : false;",
		'echo json_encode([',
		"\t'php_version' => PHP_VERSION,",
		"\t'php_major_minor' => PHP_MAJOR_VERSION . '.' . PHP_MINOR_VERSION,",
		"\t'sapi' => PHP_SAPI,",
		"\t'os' => PHP_OS,",
		"\t'server_software' => isset($_SERVER['SERVER_SOFTWARE']) ? $_SERVER['SERVER_SOFTWARE'] : null,",
		"\t'memory_limit' => ini_get('memory_limit'),",
		"\t'upload_max_filesize' => ini_get('upload_max_filesize'),",
		"\t'post_max_size' => ini_get('post_max_size'),",
		"\t'max_execution_time' => ini_get('max_execution_time'),",
		"\t'max_input_vars' => ini_get('max_input_vars'),",
		"\t'display_errors' => ini_get('display_errors'),",
		"\t'opcache_enabled' => is_array($opcache) && !empty($opcache['opcache_enabled']),",
		"\t'extensions' => $loaded,",
		"\t'wp_version' => $wpVer,",
		"\t'checked_at' => date('c'),",
		'], JSON_UNESCAPED_UNICODE);',
		'@unlink(__FILE__);',
	].join('\n');

	ensureDir(CACHE_BE_DIR);
	fs.writeFileSync(localProbe, probePhp, 'utf8');

	const client = await openFtpClient(conn);
	let info;
	try {
		await client.ensureDir(basePath);
		await client.uploadFrom(localProbe, remoteProbe);
		info = await fetchJson(probeUrl);
	} finally {
		if (fs.existsSync(localProbe)) fs.unlinkSync(localProbe);
		try {
			await client.remove(remoteProbe);
		} catch {
			// Already self-unlinked by probe
		}
		client.close();
	}

	writeJsonSafe(PHP_CACHE_FILE, { ...info, siteUrl, basePath });
	const localPhp = getLocalPhpVersion();

	console.log('\n▶ Hosting PHP Configuration:');
	console.log(`  - PHP Version      : ${info.php_version} (${info.sapi}, ${info.os})`);
	if (info.wp_version) console.log(`  - WordPress        : ${info.wp_version}`);
	if (info.server_software) console.log(`  - Web Server       : ${info.server_software}`);
	console.log(`  - memory_limit     : ${info.memory_limit}`);
	console.log(`  - upload_max_size  : ${info.upload_max_filesize} (post_max_size: ${info.post_max_size})`);
	console.log(`  - max_execution    : ${info.max_execution_time}s | max_input_vars: ${info.max_input_vars}`);
	console.log(`  - OPcache          : ${info.opcache_enabled ? 'Enabled' : 'Disabled'} | display_errors: ${info.display_errors}`);
	const missingExts = Object.entries(info.extensions || {}).filter(([, ok]) => !ok).map(([k]) => k);
	console.log(`  - Missing Exts     : ${missingExts.length ? missingExts.join(', ') : 'None (all standard WP extensions loaded)'}`);
	if (localPhp) {
		const hostMM = info.php_major_minor;
		const localMM = localPhp.split('.').slice(0, 2).join('.');
		const note = hostMM === localMM ? '✅ Match' : '⚠️ Version mismatch — avoid syntax newer than hosting PHP';
		console.log(`  - Local PHP CLI    : ${localPhp} (${note})`);
	}
	console.log(`✅ Cached to .cache/be/php-config.json\n`);
	return info;
}

function getDirtyBeFiles() {
	if (!fs.existsSync(path.join(BE_ROOT, '.git'))) return new Set();
	try {
		const out = execFileSync('git', ['status', '--porcelain', '-u'], { cwd: BE_ROOT, encoding: 'utf8' });
		const dirty = new Set();
		for (const raw of out.split(/\r?\n/)) {
			if (!raw.trim()) continue;
			let rel = raw.slice(3).trim();
			if (rel.includes(' -> ')) rel = rel.split(' -> ').pop().trim();
			rel = rel.replace(/^"|"$/g, '').replace(/\\/g, '/');
			dirty.add(rel);
		}
		return dirty;
	} catch {
		return new Set();
	}
}

async function listRemoteRecursive(client, remoteBase, relDir = '', includeAll = false, results = []) {
	const currentRemote = relDir ? path.posix.join(remoteBase, relDir) : remoteBase;
	const entries = await client.list(currentRemote);
	for (const entry of entries) {
		if (entry.name === '.' || entry.name === '..') continue;
		const rel = relDir ? `${relDir}/${entry.name}` : entry.name;
		if (entry.isDirectory) {
			if (SKIP_DIRS.has(entry.name)) continue;
			await listRemoteRecursive(client, remoteBase, rel, includeAll, results);
		} else if (entry.isFile) {
			const ext = path.extname(entry.name).toLowerCase();
			if (!includeAll && !CODE_EXTS.has(ext) && entry.name !== '.htaccess') continue;
			results.push({
				rel,
				remotePath: path.posix.join(remoteBase, rel),
				size: entry.size || 0,
				modifiedAt: entry.rawModifiedAt || (entry.modifiedAt ? String(entry.modifiedAt) : ''),
			});
		}
	}
	return results;
}

async function runPullBe(args) {
	const { conn, basePath } = loadFtpConfig();
	const dryRun = args.includes('--dry-run');
	const force = args.includes('--force');
	const includeAll = args.includes('--all');
	const singleFile = getArgValue(args, '--file');

	const client = await openFtpClient(conn);
	const dirtyFiles = getDirtyBeFiles();
	const manifest = readJsonSafe(PULL_MANIFEST_FILE, { files: {} });
	const backupStamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);

	let downloaded = 0;
	let skippedDirty = 0;

	try {
		let targets = [];
		if (singleFile) {
			const cleanRel = singleFile.replace(/\\/g, '/').replace(/^\/+/, '');
			const remotePath = path.posix.join(basePath, cleanRel);
			const size = await client.size(remotePath);
			targets = [{ rel: cleanRel, remotePath, size, modifiedAt: '' }];
		} else {
			console.log(`▶ Scanning remote BE directory: ${basePath}`);
			targets = await listRemoteRecursive(client, basePath, '', includeAll);
		}

		if (targets.length === 0) {
			console.log('ℹ️ No matching files found on hosting.');
			return;
		}

		for (const item of targets) {
			const localPath = path.resolve(BE_ROOT, item.rel);
			if (dirtyFiles.has(item.rel) && !force) {
				skippedDirty++;
				console.log(`⚠️ Skipped dirty local file: ../BE/${item.rel} (use --force to overwrite)`);
				continue;
			}

			if (dryRun) {
				console.log(`🔍 [DRY-RUN] Would pull FTP:${item.remotePath} ➔ ../BE/${item.rel}`);
				continue;
			}

			ensureDir(path.dirname(localPath));
			if (fs.existsSync(localPath)) {
				const localStat = fs.statSync(localPath);
				if (localStat.size !== item.size) {
					const backupPath = path.join(CACHE_BE_DIR, 'backups', backupStamp, item.rel);
					ensureDir(path.dirname(backupPath));
					fs.copyFileSync(localPath, backupPath);
				}
			}
			await client.downloadTo(localPath, item.remotePath);
			manifest.files[item.rel] = { size: item.size, modifiedAt: item.modifiedAt };
			downloaded++;
		}
	} finally {
		client.close();
	}

	if (!dryRun) {
		manifest.pulledAt = new Date().toISOString();
		manifest.basePath = basePath;
		writeJsonSafe(PULL_MANIFEST_FILE, manifest);
		console.log(`✅ Pulled ${downloaded} file(s) into ../BE` + (skippedDirty ? ` (${skippedDirty} dirty file(s) skipped)` : ''));
	}
}

async function runPrepBe(args) {
	console.log('▶ Step 1/2: Checking hosting PHP configuration...');
	await runPhpCheck(args);
	console.log('▶ Step 2/2: Pulling latest BE code from hosting...');
	await runPullBe(args);
	console.log('✅ BE workspace is ready for editing!');
}

function lintPhpFile(absFile, relLabel) {
	try {
		execFileSync('php', ['-l', absFile], { encoding: 'utf8', stdio: 'pipe' });
		console.log(`✅ PHP syntax OK: ../BE/${relLabel}`);
		return true;
	} catch (err) {
		if (err.code === 'ENOENT') {
			console.log(`⚠️ php CLI not found — skipping syntax check for ../BE/${relLabel}`);
			return true;
		}
		const msg = (err.stdout || err.stderr || err.message || '').trim();
		console.error(`❌ PHP syntax error in ../BE/${relLabel}:\n${msg}`);
		return false;
	}
}

function checkPhpCompatWarning(absFile, relLabel) {
	const cached = readJsonSafe(PHP_CACHE_FILE);
	if (!cached || !cached.php_major_minor) return;
	const major = parseInt(cached.php_major_minor.split('.')[0], 10);
	if (major >= 8) return;
	const src = fs.readFileSync(absFile, 'utf8');
	const php8Patterns = [/\bmatch\s*\(/, /\bstr_contains\s*\(/, /\bstr_starts_with\s*\(/, /\bstr_ends_with\s*\(/, /\benum\s+\w+/];
	for (const re of php8Patterns) {
		if (re.test(src)) {
			console.warn(`⚠️ Hosting runs PHP ${cached.php_version}: potential PHP 8+ syntax (${re.source}) in ../BE/${relLabel}`);
		}
	}
}

function getChangedBeFiles() {
	try {
		const out = execFileSync('git', ['status', '--porcelain', '-u'], { cwd: BE_ROOT, encoding: 'utf8' });
		const files = [];
		for (const raw of out.split(/\r?\n/)) {
			if (!raw.trim()) continue;
			const status = raw.slice(0, 2);
			if (status.includes('D')) continue;
			let rel = raw.slice(3).trim();
			if (rel.includes(' -> ')) rel = rel.split(' -> ').pop().trim();
			rel = rel.replace(/^"|"$/g, '').replace(/\\/g, '/');
			if (rel.endsWith('.php')) files.push(rel);
		}
		return [...new Set(files)];
	} catch (err) {
		console.error(`❌ Failed to read git status in ../BE: ${err.message}`);
		process.exit(1);
	}
}

function resolveBeTargets(args) {
	const useChanged = args.includes('--changed');
	const relFile = getArgValue(args, '--file');

	if (!useChanged && !relFile) {
		console.log('Usage: npm run deploy:be -- [--dry-run] [--force] (--file <relPath> | --changed)');
		return null;
	}

	const targets = useChanged ? getChangedBeFiles() : [relFile.replace(/\\/g, '/')];
	if (useChanged && targets.length === 0) {
		console.log('ℹ️ No changed .php files detected in ../BE.');
		return [];
	}

	for (const rel of targets) {
		const abs = path.resolve(BE_ROOT, rel);
		if (!fs.existsSync(abs)) {
			console.error(`❌ File not found in ../BE: ${rel}`);
			process.exit(1);
		}
	}
	return targets;
}

async function runDeployBe(args) {
	if (!fs.existsSync(BE_ROOT)) {
		console.log('ℹ️ SKIP: Sibling ../BE directory not found. Run "npm run be:pull" first.');
		return;
	}
	const dryRun = args.includes('--dry-run');
	const force = args.includes('--force');
	const targets = resolveBeTargets(args);
	if (!targets || targets.length === 0) return;

	// Gate 1: Verify PHP syntax + hosting PHP version compatibility before opening FTP
	let allValid = true;
	for (const rel of targets) {
		const abs = path.resolve(BE_ROOT, rel);
		if (rel.endsWith('.php')) {
			if (!lintPhpFile(abs, rel)) allValid = false;
			checkPhpCompatWarning(abs, rel);
		}
	}
	if (!allValid) {
		console.error('❌ Aborting FTP deploy due to PHP syntax errors.');
		process.exit(1);
	}

	const { conn, basePath } = loadFtpConfig();
	const manifest = readJsonSafe(PULL_MANIFEST_FILE);

	if (!manifest && !force && !dryRun) {
		console.error('❌ No pull manifest found (.cache/be/last-pull.json). Run "npm run be:pull" first or pass --force.');
		process.exit(1);
	}

	if (dryRun) {
		for (const rel of targets) {
			const remotePath = path.posix.join(basePath, rel);
			console.log(`🔍 [DRY-RUN] Would upload ../BE/${rel} ➔ FTP:${remotePath}`);
		}
		return;
	}

	const client = await openFtpClient(conn);
	try {
		for (const rel of targets) {
			const localFile = path.resolve(BE_ROOT, rel);
			const remotePath = path.posix.join(basePath, rel);

			// Gate 2: Stale-code guard against remote changes since last pull
			if (!force && manifest && manifest.files && manifest.files[rel]) {
				try {
					const remoteSize = await client.size(remotePath);
					if (remoteSize !== manifest.files[rel].size) {
						console.error(`❌ Conflict: FTP:${remotePath} changed on hosting since last pull. Run "npm run be:pull" or pass --force.`);
						process.exit(1);
					}
				} catch {
					// File may not exist remotely yet (new file)
				}
			}

			await client.ensureDir(path.posix.dirname(remotePath));
			await client.uploadFrom(localFile, remotePath);
			if (manifest && manifest.files) {
				manifest.files[rel] = { size: fs.statSync(localFile).size, modifiedAt: new Date().toISOString() };
			}
			console.log(`✅ Uploaded ../BE/${rel} ➔ ${remotePath}`);
		}
	} finally {
		client.close();
	}
	if (manifest) writeJsonSafe(PULL_MANIFEST_FILE, manifest);
}

async function main() {
	const args = process.argv.slice(2);
	const mode = args[0] || '--map';
	const rest = args.slice(1);
	const query = args.find((a) => !a.startsWith('--')) || '';

	if (mode === '--diff') {
		runDiff(query);
	} else if (mode === '--deploy') {
		await runDeployBe(rest);
	} else if (mode === '--php-check') {
		await runPhpCheck(rest);
	} else if (mode === '--pull') {
		await runPullBe(rest);
	} else if (mode === '--prep') {
		await runPrepBe(rest);
	} else {
		runMap(query);
	}
}

if (require.main === module) {
	main().catch((err) => {
		console.error('❌ syncBeFtp error:', err.message);
		process.exit(1);
	});
}

module.exports = { runMap, runDiff, runPhpCheck, runPullBe, runPrepBe };
