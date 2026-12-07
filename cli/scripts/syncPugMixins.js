const fs = require('fs');
const path = require('path');
const chokidar = require('chokidar');

const vscodeDir = path.resolve(__dirname, '../../.vscode');
const snippetsPath = path.resolve(vscodeDir, 'pug-mixins.code-snippets');
const componentsDir = path.resolve(__dirname, '../../src/components');

function walkPugFiles(dir) {
	let files = [];
	if (!fs.existsSync(dir)) return files;
	fs.readdirSync(dir).forEach((file) => {
		const fullPath = path.join(dir, file);
		if (fs.statSync(fullPath).isDirectory()) {
			files = files.concat(walkPugFiles(fullPath));
		} else if (file.endsWith('.pug')) {
			files.push(fullPath);
		}
	});
	return files;
}

// Phân tích tham số mixin thành tab-stops $1, $2 sạch cho VS Code snippet
function formatSnippetBody(name, argsStr) {
	if (!argsStr || !argsStr.trim()) {
		return `+${name}()$0`;
	}

	const args = argsStr.split(',').map((a) => a.trim());
	const formattedArgs = args.map((arg, idx) => {
		const cleanArg = arg.replace(/\s*=\s*/g, '=');
		return `\${${idx + 1}:${cleanArg}}`;
	});

	return `+${name}(${formattedArgs.join(', ')})$0`;
}

function syncPugMixins(silent = false) {
	try {
		if (!fs.existsSync(vscodeDir)) {
			fs.mkdirSync(vscodeDir, { recursive: true });
		}

		const pugFiles = walkPugFiles(componentsDir);
		const snippets = {};
		const regex = /^mixin\s+([a-zA-Z0-9_-]+)\s*\((.*?)\)/gm;
		let total = 0;

		pugFiles.forEach((file) => {
			const content = fs.readFileSync(file, 'utf8');
			const relFile = path.relative(path.resolve(__dirname, '../..'), file).replace(/\\/g, '/');
			let m;

			while ((m = regex.exec(content)) !== null) {
				const name = m[1];
				const args = m[2];
				const snippetBody = formatSnippetBody(name, args);

				snippets[`Pug Mixin: +${name}`] = {
					scope: 'pug,jade',
					prefix: [`+${name}`, name, `mixin-${name}`],
					body: [snippetBody],
					description: `Mixin: +${name}(${args}) [${relFile}]`,
				};
				total++;
			}
		});

		fs.writeFileSync(snippetsPath, JSON.stringify(snippets, null, '\t'), 'utf8');
		if (!silent) {
			console.log(`💡 [Mixins] Đã tự động nạp ${total} Pug mixins vào gợi ý VS Code!`);
		}
		return true;
	} catch (err) {
		console.error('❌ Lỗi khi đồng bộ Pug mixins:', err.message);
		return false;
	}
}

// Chế độ Watch độc lập hoặc được nhúng vào dev process
function watchPugMixins() {
	syncPugMixins(true);

	const watcher = chokidar.watch(['src/components/**/*.pug'], {
		ignoreInitial: true,
		awaitWriteFinish: {
			stabilityThreshold: 100,
			pollInterval: 50,
		},
	});

	let debounceTimer;
	const triggerSync = (action, filePath) => {
		clearTimeout(debounceTimer);
		debounceTimer = setTimeout(() => {
			syncPugMixins();
		}, 150);
	};

	watcher.on('add', (filePath) => triggerSync('add', filePath));
	watcher.on('change', (filePath) => triggerSync('change', filePath));
	watcher.on('unlink', (filePath) => triggerSync('unlink', filePath));

	return watcher;
}

if (require.main === module) {
	if (process.argv.includes('--watch')) {
		console.log('👀 Đang theo dõi mọi mixin mới trong src/components/ để tự động nạp gợi ý...');
		watchPugMixins();
	} else {
		syncPugMixins();
	}
}

module.exports = { syncPugMixins, watchPugMixins };
