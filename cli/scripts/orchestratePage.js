const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const { runBatchScaffold, scaffoldSection } = require('./figmaScaffold');

function parseArgs(argv) {
	const opts = {
		spec: '',
		module: 'Home',
		section: '',
		page: 'index.pug',
		key: '',
		pattern: 'auto',
		force: false,
		dryRun: false,
		skipVerify: false,
		skipIndex: false,
	};
	for (const arg of argv) {
		if (arg.startsWith('--spec=')) opts.spec = arg.slice(7).trim();
		else if (arg.startsWith('--batch=')) opts.spec = arg.slice(8).trim();
		else if (arg.startsWith('--module=')) opts.module = arg.slice(9).trim();
		else if (arg.startsWith('--section=')) opts.section = arg.slice(10).trim();
		else if (arg.startsWith('--page=')) opts.page = arg.slice(7).trim();
		else if (arg.startsWith('--key=')) opts.key = arg.slice(6).trim();
		else if (arg.startsWith('--pattern=')) opts.pattern = arg.slice(10).trim();
		else if (arg === '--force') opts.force = true;
		else if (arg === '--dry-run') opts.dryRun = true;
		else if (arg === '--skip-verify') opts.skipVerify = true;
		else if (arg === '--skip-index') opts.skipIndex = true;
	}
	return opts;
}

function main() {
	const opts = parseArgs(process.argv.slice(2));
	let results = [];

	if (opts.spec) {
		const fullSpec = path.resolve(process.cwd(), opts.spec);
		if (!fs.existsSync(fullSpec)) {
			console.error(`❌ Blueprint not found: ${opts.spec}`);
			process.exit(1);
		}
		const blueprint = JSON.parse(fs.readFileSync(fullSpec, 'utf8'));
		results = runBatchScaffold(blueprint, opts);
	} else if (opts.section) {
		results = [scaffoldSection(opts)];
	} else {
		console.log('Usage: npm run codegen:page -- --spec=<blueprint.json> [--dry-run] [--skip-verify]');
		console.log('   or: npm run codegen:page -- --module=Home --section=HomeHero --pattern=hero [--page=index.pug]');
		process.exit(1);
	}

	console.log(`\n📦 Codegen summary (${results.length} section(s)):`);
	for (const r of results) {
		const tag = r.dryRun ? '[DRY-RUN] ' : '';
		console.log(`  - ${tag}${r.module}/${r.section} [${r.pattern}] -> ${r.createdFiles.join(', ')}`);
	}

	if (opts.dryRun) {
		console.log('\nℹ️  Dry-run mode: skipped context:index and verify.');
		return;
	}

	if (!opts.skipIndex) {
		try {
			execSync('npm run context:index', { stdio: 'inherit' });
		} catch (e) {
			console.warn('⚠️  context:index warning (non-fatal)');
		}
	}

	if (!opts.skipVerify) {
		console.log('\n🔍 Running npm run verify...');
		try {
			execSync('npm run verify', { stdio: 'inherit' });
			console.log('\n✅ Orchestration complete: codegen + verify PASSED.');
		} catch (e) {
			console.error('\n❌ Verification failed. Fix reported lint/build issues.');
			process.exit(1);
		}
	}
}

main();
