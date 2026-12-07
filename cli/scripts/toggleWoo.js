const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const configPath = path.resolve(__dirname, '../../config.json');
const args = process.argv.slice(2).map(a => a.toLowerCase());

const mainTarget = args[0] || '';
const subArg     = args[1] || '';

try {
	const configContent = fs.readFileSync(configPath, 'utf8');
	const config = JSON.parse(configContent);
	if (!config.woocommerce_modules) {
		config.woocommerce_modules = {
			cart: true,
			quickAddToCart: true,
			quantityHandler: true,
			search: true,
			checkout: true,
			ordersList: true,
			productDetail: true,
			loadingBar: true,
		};
	}

	// Trường hợp 1: npm run woocommerce on / off  (Toggle toàn bộ WooCommerce CSS + JS)
	if (mainTarget === 'on' || mainTarget === 'off') {
		config.woocommerce = (mainTarget === 'on');
		const statusText = config.woocommerce ? '\x1b[32mON (biên dịch WooCommerce CSS + JS)\x1b[0m' : '\x1b[31mOFF (bỏ qua WooCommerce, build nhẹ)\x1b[0m';
		console.log(`\n⚙️  WooCommerce Mode: ${statusText}`);
	}
	// Trường hợp 2: npm run woo:js on / off  (Toggle tất cả JS modules)
	else if (mainTarget === 'js' && (subArg === 'on' || subArg === 'off')) {
		const isJsOn = (subArg === 'on');
		Object.keys(config.woocommerce_modules).forEach(key => {
			config.woocommerce_modules[key] = isJsOn;
		});
		const statusText = isJsOn ? '\x1b[32mTất cả JS modules được BẬT\x1b[0m' : '\x1b[31mTất cả JS modules bị TẮT\x1b[0m';
		console.log(`\n⚙️  WooCommerce JS Modules: ${statusText}`);
	}
	// Trường hợp 3: npm run woo:module <name> <on/off>  (Toggle module cụ thể)
	else if (mainTarget === 'module' && subArg && (args[2] === 'on' || args[2] === 'off')) {
		const moduleName = subArg;
		const isModuleOn = (args[2] === 'on');
		if (config.woocommerce_modules.hasOwnProperty(moduleName)) {
			config.woocommerce_modules[moduleName] = isModuleOn;
			console.log(`\n⚙️  WooCommerce Module [\x1b[33m${moduleName}\x1b[0m]: ${isModuleOn ? '\x1b[32mON\x1b[0m' : '\x1b[31mOFF\x1b[0m'}`);
		} else {
			console.log(`❌ Module "${moduleName}" không tồn tại. Danh sách module có sẵn: ${Object.keys(config.woocommerce_modules).join(', ')}`);
			process.exit(1);
		}
	}
	else {
		console.log('\x1b[33m%s\x1b[0m', '⚠️  Cú pháp không hợp lệ. Các câu lệnh được hỗ trợ:');
		console.log('   • npm run woocommerce on  / off    (Bật/Tắt toàn bộ WooCommerce)');
		console.log('   • npm run woo:js on / off          (Bật/Tắt tất cả JS modules của WooCommerce)');
		console.log('   • node cli/scripts/toggleWoo.js module <name> <on/off>  (Bật/Tắt module JS cụ thể)');
		process.exit(1);
	}

	fs.writeFileSync(configPath, JSON.stringify(config, null, '\t') + '\n', 'utf8');

	console.log(`🚀 Bắt đầu biên dịch lại...\n`);

	// Chạy esbuild build
	spawnSync('node', ['esbuild.js', 'build'], {
		stdio: 'inherit',
		cwd: path.resolve(__dirname, '../..'),
		shell: true,
	});

} catch (error) {
	console.error('❌ Lỗi cập nhật config.json:', error.message);
	process.exit(1);
}
