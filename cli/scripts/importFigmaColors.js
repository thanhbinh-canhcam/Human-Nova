const fs = require('fs');
const path = require('path');

const inputPath = fs.existsSync(path.resolve(__dirname, '../inputs/colors_input.txt'))
	? path.resolve(__dirname, '../inputs/colors_input.txt')
	: fs.existsSync(path.resolve(__dirname, 'inputs/colors_input.txt'))
		? path.resolve(__dirname, 'inputs/colors_input.txt')
		: path.resolve(__dirname, '../colors_input.txt');

const tailwindConfigPath = path.resolve(__dirname, '../../tailwind.config.js');
const sassFilePath = path.resolve(__dirname, '../../src/components/tailwind/styles-variants.sass');
const vscodeDir = path.resolve(__dirname, '../../.vscode');
const customDataPath = path.resolve(vscodeDir, 'css-custom-data.json');
const snippetsPath = path.resolve(vscodeDir, 'css-variables.code-snippets');
const cssVarsFilePath = path.resolve(vscodeDir, 'css-variables.css');

// Hàm convert object màu thành list của SASS
function formatSassList(colorObj) {
	if (typeof colorObj === 'string') {
		return `(${colorObj})`;
	}
	// Sắp xếp các key theo thứ tự số tăng dần (1, 2, 3...)
	const keys = Object.keys(colorObj).sort((a, b) => Number(a) - Number(b));
	const values = keys.map((key) => colorObj[key]);
	return `(${values.join(', ')})`;
}

// Tự động sinh file .vscode/css-custom-data.json, css-variables.css và css-variables.code-snippets
function generateCssAutocompleteData(colors) {
	try {
		if (!fs.existsSync(vscodeDir)) {
			fs.mkdirSync(vscodeDir, { recursive: true });
		}

		const cssVars = [
			{ name: '--vw', value: '1vw', desc: 'Viewport unit (1vw trên Desktop, 16px dưới 1200px)' },
			{ name: '--white', value: '#fff', desc: 'Static White Color' },
			{ name: '--black', value: '#000', desc: 'Static Black Color' },
		];

		if (colors && colors.primary) {
			const keys = Object.keys(colors.primary).sort((a, b) => Number(a) - Number(b));
			keys.forEach((k) => {
				cssVars.push({
					name: `--primary-${k}`,
					value: colors.primary[k],
					desc: `Primary color ${k} (${colors.primary[k]})`,
				});
			});
		}

		if (colors && colors.secondary) {
			const keys = Object.keys(colors.secondary).sort((a, b) => Number(a) - Number(b));
			keys.forEach((k) => {
				cssVars.push({
					name: `--secondary-${k}`,
					value: colors.secondary[k],
					desc: `Secondary color ${k} (${colors.secondary[k]})`,
				});
			});
		}

		cssVars.push({
			name: '--linear-1',
			value: 'linear-gradient(224deg, #113083 0%, #0083c6 100%)',
			desc: 'Linear gradient 1',
		});

		// 1. Ghi file css-custom-data.json (Dành cho VS Code Native CSS Autocomplete)
		const customData = {
			version: 1.1,
			properties: cssVars.map((v) => ({
				name: v.name,
				description: `${v.desc}: ${v.value}`,
			})),
		};
		fs.writeFileSync(customDataPath, JSON.stringify(customData, null, '\t'), 'utf8');

		// 2. Ghi file css-variables.css (Dành riêng cho extension CSS Variable Autocomplete index chính xác biến & màu)
		const cssContent = `:root {\n${cssVars.map((v) => `\t${v.name}: ${v.value};`).join('\n')}\n}\n`;
		fs.writeFileSync(cssVarsFilePath, cssContent, 'utf8');

		// 3. Ghi file css-variables.code-snippets (Dành cho Snippet gợi ý tức thì khi gõ var, var-, -- hoặc tên màu)
		const snippets = {
			'var-wrapper': {
				scope: 'sass,scss,css,postcss,html,pug',
				prefix: ['var', 'var()'],
				body: ['var(--${1:primary-1})'],
				description: 'CSS var(--...) function wrapper',
			},
		};
		cssVars.forEach((v) => {
			const cleanName = v.name.replace(/^--/, '');
			snippets[`var(${v.name})`] = {
				scope: 'sass,scss,css,postcss,html,pug',
				prefix: [
					v.name,
					cleanName,
					`var-${cleanName}`,
					`var--${cleanName}`,
					`var(${v.name})`,
					`var(${cleanName})`,
				],
				body: [`var(${v.name})`],
				description: `${v.desc} -> var(${v.name})`,
			};
		});
		fs.writeFileSync(snippetsPath, JSON.stringify(snippets, null, '\t'), 'utf8');

		console.log(
			'💡 Đã cập nhật tự động .vscode/css-variables.css, css-custom-data.json & css-variables.code-snippets!'
		);
	} catch (err) {
		console.warn('⚠️ Không thể tự động tạo file gợi ý CSS:', err.message);
	}
}

// Hàm đồng bộ màu sắc từ tailwind.config.js sang styles-variants.sass
function syncTailwindToSass() {
	try {
		// Xóa cache của require phòng khi config được cập nhật trước đó
		delete require.cache[require.resolve(tailwindConfigPath)];
		const config = require(tailwindConfigPath);

		if (!config || !config.theme || !config.theme.extend || !config.theme.extend.colors) {
			console.error('❌ Không tìm thấy config.theme.extend.colors trong tailwind.config.js');
			return false;
		}

		const colors = config.theme.extend.colors;
		const primaryList = formatSassList(colors.primary);
		const secondaryList = formatSassList(colors.secondary);

		let sassContent = fs.readFileSync(sassFilePath, 'utf8');
		sassContent = sassContent.replace(/^\$colors-primary:.*$/m, `$colors-primary: ${primaryList}`);
		sassContent = sassContent.replace(/^\$colors-secondary:.*$/m, `$colors-secondary: ${secondaryList}`);

		fs.writeFileSync(sassFilePath, sassContent, 'utf8');
		console.log('✅ Đã đồng bộ màu từ Tailwind Config vào styles-variants.sass thành công!');
		console.log(`   $colors-primary: ${primaryList}`);
		console.log(`   $colors-secondary: ${secondaryList}`);

		// Tự động sinh file gợi ý VS Code
		generateCssAutocompleteData(colors);
		return true;
	} catch (error) {
		console.error('❌ Đã xảy ra lỗi khi đồng bộ màu sắc sang SASS:', error);
		return false;
	}
}

// Chạy chính
function run() {
	const isSyncOnlyArg = process.argv.includes('--sync-only') || process.env.SYNC_ONLY === 'true';

	let colorsText = '';
	if (fs.existsSync(inputPath)) {
		colorsText = fs.readFileSync(inputPath, 'utf8').trim();
	}

	// Tự động phát hiện nếu file trống hoặc chỉ chứa comment placeholder
	const hasColors =
		colorsText.length > 0 &&
		!colorsText.startsWith('/*') &&
		/['"]?([a-zA-Z0-9_-]+)\/([a-zA-Z0-9_-]+)['"]?\s*:\s*/.test(colorsText);

	// Nếu được yêu cầu sync-only hoặc không có màu mới để import, tự động chuyển sang chế độ đồng bộ SASS
	if (isSyncOnlyArg || !hasColors) {
		console.log('🔄 Đang đồng bộ màu sắc từ Tailwind Config sang SASS...');
		syncTailwindToSass();
		return;
	}

	// Chế độ Import màu từ Figma
	try {
		// Regex bóc tách dạng: 'Primary/1': '#016c51'
		const colorRegex =
			/['"]?([a-zA-Z0-9_-]+)\/([a-zA-Z0-9_-]+)['"]?\s*:\s*['"]?(#[a-zA-Z0-9]{3,8}|[a-zA-Z0-9]+)['"]?/g;
		let match;
		const parsed = {};

		while ((match = colorRegex.exec(colorsText)) !== null) {
			const category = match[1].toLowerCase();
			const key = match[2];
			const hex = match[3];

			if (!parsed[category]) {
				parsed[category] = {};
			}
			parsed[category][key] = hex;
		}

		let tailwindContent = fs.readFileSync(tailwindConfigPath, 'utf8');
		let updated = false;

		for (const [category, valObj] of Object.entries(parsed)) {
			let objStr = `${category}: {\n`;
			const sortedKeys = Object.keys(valObj).sort((a, b) => Number(a) - Number(b));
			for (const k of sortedKeys) {
				objStr += `\t\t\t\t\t${k}: '${valObj[k]}',\n`;
			}
			objStr += `\t\t\t\t}`;

			const replaceRegex = new RegExp(`${category}:\\s*\\{[^}]+\\}`, 'm');
			if (replaceRegex.test(tailwindContent)) {
				tailwindContent = tailwindContent.replace(replaceRegex, objStr);
				updated = true;
				console.log(`🔥 Đã cập nhật nhóm màu [${category}] trong Tailwind Config.`);
			} else {
				console.log(`⚠️ Cảnh báo: Nhóm màu [${category}] không khớp trong tailwind.config.js.`);
			}
		}

		if (updated) {
			fs.writeFileSync(tailwindConfigPath, tailwindContent, 'utf8');
			console.log('✅ Đã ghi cấu hình mới vào tailwind.config.js!');
			console.log('🔄 Đang tự động đồng bộ sang SASS...');
			syncTailwindToSass();
		} else {
			console.log('ℹ️ Không có nhóm màu nào được cập nhật trong tailwind.config.js.');
		}
	} catch (error) {
		console.error('❌ Có lỗi xảy ra khi import màu từ Figma:', error);
	}
}

if (require.main === module) {
	run();
}

module.exports = { run, syncTailwindToSass };
