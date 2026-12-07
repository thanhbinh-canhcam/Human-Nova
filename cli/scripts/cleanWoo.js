const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const rootDir     = path.resolve(__dirname, '../..');
const templateDir = path.resolve(__dirname, '../templates/woocommerce');
const sassDir     = path.resolve(rootDir, 'src/components/woocommerce');
const jsDir       = path.resolve(rootDir, 'src/js/woocommerce');
const configPath  = path.resolve(rootDir, 'config.json');

const action = (process.argv[2] || '').toLowerCase();

function copyFolderRecursiveSync(from, to) {
	if (!fs.existsSync(from)) return;
	if (!fs.existsSync(to)) fs.mkdirSync(to, { recursive: true });
	const items = fs.readdirSync(from, { withFileTypes: true });
	items.forEach(item => {
		const srcPath  = path.join(from, item.name);
		const destPath = path.join(to, item.name);
		if (item.isDirectory()) {
			copyFolderRecursiveSync(srcPath, destPath);
		} else {
			fs.copyFileSync(srcPath, destPath);
		}
	});
}

function removeFolderRecursiveSync(dirPath) {
	if (!fs.existsSync(dirPath)) return;
	const items = fs.readdirSync(dirPath, { withFileTypes: true });
	items.forEach(item => {
		const fullPath = path.join(dirPath, item.name);
		if (item.isDirectory()) {
			removeFolderRecursiveSync(fullPath);
		} else {
			fs.unlinkSync(fullPath);
		}
	});
	fs.rmdirSync(dirPath);
}

function updateConfigWooStatus(status) {
	if (fs.existsSync(configPath)) {
		const content = fs.readFileSync(configPath, 'utf8');
		const json = JSON.parse(content);
		json.woocommerce = status;
		fs.writeFileSync(configPath, JSON.stringify(json, null, '\t') + '\n', 'utf8');
	}
}

function triggerBuild() {
	console.log(`\n🚀 Tiến hành biên dịch lại dự án...\n`);
	spawnSync('node', ['esbuild.js', 'build'], {
		stdio: 'inherit',
		cwd: rootDir,
		shell: true,
	});
}

// ─── ACTION 1: CLEAN / PURGE WOOCOMMERCE ─────────────────────────────────────
if (action === 'clean' || action === 'purge' || action === 'delete') {
	console.log('📦 Đang tạo bản sao lưu template WooCommerce vào cli/templates/woocommerce/...');
	copyFolderRecursiveSync(sassDir, path.join(templateDir, 'components'));
	copyFolderRecursiveSync(jsDir, path.join(templateDir, 'js'));

	console.log('🗑️  Đang dọn dẹp các file CSS và JS WooCommerce khỏi src/...');
	removeFolderRecursiveSync(sassDir);
	removeFolderRecursiveSync(jsDir);

	updateConfigWooStatus(false);
	console.log('✅ Đã xóa toàn bộ file WooCommerce khỏi src/ để tránh lẫn lộn khi tìm kiếm.');
	triggerBuild();
}

// ─── ACTION 2: RESTORE WOOCOMMERCE ───────────────────────────────────────────
else if (action === 'restore') {
	const tplSass = path.join(templateDir, 'components');
	const tplJs   = path.join(templateDir, 'js');

	if (!fs.existsSync(tplSass) && !fs.existsSync(tplJs)) {
		console.error('❌ Không tìm thấy bản sao lưu template WooCommerce trong cli/templates/woocommerce/');
		process.exit(1);
	}

	console.log('♻️  Đang khôi phục các file SASS và JS WooCommerce vào src/...');
	copyFolderRecursiveSync(tplSass, sassDir);
	copyFolderRecursiveSync(tplJs, jsDir);

	updateConfigWooStatus(true);
	console.log('✅ Đã khôi phục thành công WooCommerce SASS & JS.');
	triggerBuild();
}

// ─── HELP ───────────────────────────────────────────────────────────────────
else {
	console.log('\x1b[33m%s\x1b[0m', '⚠️  Vui lòng chỉ định hành động: "clean" hoặc "restore"');
	console.log('   • npm run woo:clean    (Xóa sạch các file WooCommerce khỏi src/ & sao lưu dự phòng)');
	console.log('   • npm run woo:restore  (Khôi phục lại toàn bộ file WooCommerce SASS & JS vào src/)');
	process.exit(1);
}
