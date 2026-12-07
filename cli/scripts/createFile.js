#!/usr/bin/env node

const fs = require('fs');
const clc = require('cli-color');
const path = require('path');
const inquirer = require('inquirer');

const slugify = (text) => {
	return text
		.toString()
		.trim()
		.replace(/\s+/g, '-') // Thay khoảng trắng bằng -
		.replace(/[^\w\-]+/g, '') // Xóa ký tự đặc biệt
		.replace(/\-\-+/g, '-'); // Xóa -- trùng lặp
};

function deleteFolderRecursive(directoryPath) {
	if (fs.existsSync(directoryPath)) {
		fs.readdirSync(directoryPath).forEach((file) => {
			const curPath = path.join(directoryPath, file);
			if (fs.lstatSync(curPath).isDirectory()) {
				deleteFolderRecursive(curPath);
			} else {
				fs.unlinkSync(curPath);
			}
		});
		fs.rmdirSync(directoryPath);
	}
}

function getAvailablePages() {
	const pagesDir = './src/pages';
	if (!fs.existsSync(pagesDir)) return [];
	return fs
		.readdirSync(pagesDir)
		.filter((f) => f.endsWith('.pug') && !f.startsWith('_') && fs.lstatSync(path.join(pagesDir, f)).isFile());
}

function getAvailableModules() {
	const modulesDir = './src/components/modules';
	if (!fs.existsSync(modulesDir)) return [];
	return fs.readdirSync(modulesDir).filter((f) => fs.lstatSync(path.join(modulesDir, f)).isDirectory());
}

function getAvailableComponents() {
	const compDir = './src/components/global';
	if (!fs.existsSync(compDir)) return [];
	return fs.readdirSync(compDir).filter((f) => fs.lstatSync(path.join(compDir, f)).isDirectory());
}

function getSectionsInModule(moduleName) {
	const modulePath = path.join('./src/components/modules', moduleName);
	if (!fs.existsSync(modulePath)) return [];

	const results = [];
	const items = fs.readdirSync(modulePath);

	items.forEach((item) => {
		const itemPath = path.join(modulePath, item);
		if (fs.lstatSync(itemPath).isDirectory()) {
			if (item === 'List' || item === 'Detail') {
				const subItems = fs.readdirSync(itemPath);
				subItems.forEach((subItem) => {
					const subItemPath = path.join(itemPath, subItem);
					if (fs.lstatSync(subItemPath).isDirectory()) {
						results.push({
							moduleName,
							category: item,
							sectionName: subItem,
							folderOnDisk: subItemPath,
							label: `${item}/${subItem}`,
						});
					}
				});
			} else {
				results.push({
					moduleName,
					category: null,
					sectionName: item,
					folderOnDisk: itemPath,
					label: item,
				});
			}
		} else if (item.endsWith('.pug') || item.endsWith('.sass')) {
			const baseName = path.basename(item, path.extname(item));
			if (!results.some((r) => r.sectionName === baseName)) {
				results.push({
					moduleName,
					category: null,
					sectionName: baseName,
					folderOnDisk: itemPath,
					isFile: true,
					label: `${item} (File)`,
				});
			}
		}
	});
	return results;
}

function getSectionsFromPage(pageFileName) {
	const pagePath = path.join('./src/pages', pageFileName);
	if (!fs.existsSync(pagePath)) return [];

	const content = fs.readFileSync(pagePath, 'utf-8');
	const lines = content.split(/\r?\n/);
	const sections = [];

	const includeRegex = /^[ \t]*include[ \t]+.*components\/modules\/([^/\s\r\n]+)\/(.+)/i;

	lines.forEach((line) => {
		const match = line.match(includeRegex);
		if (match) {
			const moduleName = match[1];
			let fullSubPath = match[2].trim().replace(/\.pug$/i, '');
			const parts = fullSubPath.split('/').filter(Boolean);

			let sectionName = parts[parts.length - 1];
			let sectionDirName = parts.length > 1 ? parts[parts.length - 2] : sectionName;
			let category =
				parts.length > 2 ? parts[0] : parts.length === 2 && parts[0] !== sectionDirName ? parts[0] : null;

			let folderOnDisk = path.join(
				'./src/components/modules',
				moduleName,
				...(category ? [category] : []),
				sectionDirName
			);

			if (!fs.existsSync(folderOnDisk)) {
				const directPath = path.join('./src/components/modules', moduleName, fullSubPath);
				if (fs.existsSync(directPath)) {
					folderOnDisk = directPath;
				} else {
					folderOnDisk = path.join('./src/components/modules', moduleName, sectionName);
				}
			}

			sections.push({
				moduleName,
				sectionName: sectionDirName || sectionName,
				category,
				fullSubPath,
				folderOnDisk,
				rawLine: line.trim(),
				label: `[${moduleName}] ${category ? `${category}/` : ''}${sectionDirName || sectionName}`,
			});
		}
	});
	return sections;
}

function removeIncludeFromDefault(name) {
	const layoutPath = `./src/pages/_layout/_default.pug`;
	if (fs.existsSync(layoutPath)) {
		let content = fs.readFileSync(layoutPath, 'utf-8');
		const escapedName = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
		const includePattern = new RegExp(
			`^[\\t ]*include[\\t ]+.*components/global/${escapedName}(?:/[^\\r\\n]*)?\\r?\\n?`,
			'gmi'
		);
		if (includePattern.test(content)) {
			content = content.replace(includePattern, '');
			fs.writeFileSync(layoutPath, content);
			console.log(clc.yellow(`✓ Removed include for ${name} from _default.pug`));
		}
	}
}

function removeComponentIncludeFromAllPages(name) {
	const pagesDir = `./src/pages`;
	if (!fs.existsSync(pagesDir)) return;
	const files = fs.readdirSync(pagesDir).filter((f) => f.endsWith('.pug'));
	const escapedName = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
	const includePattern = new RegExp(
		`^[\\t ]*include[\\t ]+.*components/global/${escapedName}(?:/[^\\r\\n]*)?\\r?\\n?`,
		'gmi'
	);

	files.forEach((file) => {
		const filePath = path.join(pagesDir, file);
		let content = fs.readFileSync(filePath, 'utf-8');
		if (includePattern.test(content)) {
			content = content.replace(includePattern, '');
			fs.writeFileSync(filePath, content);
			console.log(clc.yellow(`✓ Removed include for global component [${name}] from ${file}`));
		}
	});
}

function removeModuleIncludeFromAllPages(name) {
	const pagesDir = `./src/pages`;
	if (!fs.existsSync(pagesDir)) return;
	const files = fs.readdirSync(pagesDir).filter((f) => f.endsWith('.pug'));
	const escapedName = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
	const includePattern = new RegExp(
		`^[\\t ]*include[\\t ]+.*components/modules/${escapedName}(?:/[^\\r\\n]*)?\\r?\\n?`,
		'gmi'
	);

	files.forEach((file) => {
		const filePath = path.join(pagesDir, file);
		let content = fs.readFileSync(filePath, 'utf-8');
		if (includePattern.test(content)) {
			content = content.replace(includePattern, '');
			fs.writeFileSync(filePath, content);
			console.log(clc.yellow(`✓ Removed include for module ${name} from ${file}`));
		}
	});
}

function removeSectionIncludeFromPage(pagePath, moduleName, sectionName) {
	if (fs.existsSync(pagePath)) {
		let content = fs.readFileSync(pagePath, 'utf-8');
		const escapedModule = moduleName ? moduleName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') : '[^/\\s]+';
		const escapedSection = sectionName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
		const includePattern = new RegExp(
			`^[\\t ]*include[\\t ]+.*components/modules/${escapedModule}/.*${escapedSection}(?:/[^\\r\\n]*)?\\r?\\n?`,
			'gmi'
		);
		if (includePattern.test(content)) {
			content = content.replace(includePattern, '');
			fs.writeFileSync(pagePath, content);
			console.log(clc.yellow(`✓ Removed include for section ${sectionName} from ${path.basename(pagePath)}`));
		}
	}
}

function writePageFile(pagePath, includes) {
	const basePugTemplate = `extends ./_layout/_default.pug
\nblock var
	- var title = ''
	- var bodyClass = ''
\nblock main`;

	if (fs.existsSync(pagePath)) {
		let content = fs.readFileSync(pagePath, 'utf-8');
		const linesToAdd = includes
			.split('\n')
			.map((line) => line.trim())
			.filter((line) => line && !content.includes(line));

		if (linesToAdd.length > 0) {
			const lines = content.split('\n');
			let blockMainIndex = lines.findIndex((line) => line.trim() === 'block main');

			if (blockMainIndex !== -1) {
				while (lines.length > 0 && lines[lines.length - 1].trim() === '') {
					lines.pop();
				}
				lines.push(...linesToAdd.map((inc) => `\t${inc}`));
				lines.push('');
				fs.writeFileSync(pagePath, lines.join('\n'));
			} else {
				fs.appendFileSync(pagePath, `\nblock main\n${linesToAdd.map((inc) => `\t${inc}`).join('\n')}`);
			}
			console.log(clc.cyan(`Updated existing page: ${path.basename(pagePath)}`));
		}
	} else {
		const formattedIncludes = includes
			.split('\n')
			.map((line) => line.trim())
			.filter((line) => line)
			.map((line) => `\t${line}`)
			.join('\n');
		fs.writeFileSync(pagePath, `${basePugTemplate}\n${formattedIncludes}`);
		console.log(clc.green(`Created new page: ${path.basename(pagePath)}`));
	}
}

function writeModuleFiles(dir, name) {
	const pugPath = `${dir}/${name}.pug`;
	const sassPath = `${dir}/${name}.sass`;
	const className = `section-${name}`;

	const defaultPugContent = `section.${className}
	.container
		.block-header
			span.subtitle Subtitle
			h2.title-heading Title Heading
			p.desc Description text goes here...
		.block-content
			.row
				.col-12.col-md-6.col-lg-4
					a.item-${name}.group(href="#")
						.sub-item-thumb.zoom-img(class="img-ratio ratio:pt-[240_380]")
							+PugImg(1)
							span.sub-item-badge Mới
						.sub-item-body
							.sub-item-meta
								span.sub-item-date 13/11/2026
							h3.sub-item-title Tiêu đề bài viết hoặc dịch vụ
							p.sub-item-desc Tóm tắt nội dung mô tả chi tiết...
						.sub-item-action
							span.text Xem chi tiết
							span.sub-item-icon
`;

	const defaultSassContent = `.${className}
	@apply section-py-80 relative overflow-hidden
	.block-content
		@apply mt-base
`;

	if (!fs.existsSync(pugPath)) {
		fs.writeFileSync(pugPath, defaultPugContent);
	}
	if (!fs.existsSync(sassPath)) {
		fs.writeFileSync(sassPath, defaultSassContent);
	}
}

function createComponent(name, importToDefault = true, targetPages = []) {
	const defaultPath = `./src/components/global/${name}`;
	const layoutPath = `./src/pages/_layout/_default.pug`;

	if (!fs.existsSync(defaultPath)) fs.mkdirSync(defaultPath, { recursive: true });
	const pugFile = `${defaultPath}/${name}.pug`;
	const sassFile = `${defaultPath}/${name}.sass`;
	const className = `section-${name}`;
	const defaultPugContent = `section.${className}
	.container
		.block-header
			span.subtitle Subtitle
			h2.title-heading Title Heading
			p.desc Description text goes here...
		.block-content
			.row
				.col-12.col-md-6.col-lg-4
					a.item-${name}.group(href="#")
						.sub-item-thumb.zoom-img(class="img-ratio ratio:pt-[240_380]")
							+PugImg(1)
							span.sub-item-badge Mới
						.sub-item-body
							.sub-item-meta
								span.sub-item-date 13/11/2026
							h3.sub-item-title Tiêu đề bài viết hoặc dịch vụ
							p.sub-item-desc Tóm tắt nội dung mô tả chi tiết...
						.sub-item-action
							span.text Xem chi tiết
							span.sub-item-icon
`;

	const defaultSassContent = `.${className}
	@apply section-py-80 relative overflow-hidden
	.block-content
		@apply mt-base
`;

	if (!fs.existsSync(pugFile)) fs.writeFileSync(pugFile, defaultPugContent);
	if (!fs.existsSync(sassFile)) fs.writeFileSync(sassFile, defaultSassContent);

	if (importToDefault && fs.existsSync(layoutPath)) {
		let layoutContent = fs.readFileSync(layoutPath, 'utf-8');
		const includeStatement = `include ../../components/global/${name}/${name}.pug`;
		if (!layoutContent.includes(includeStatement)) {
			const lines = layoutContent.split('\n');
			let targetIndex = -1;
			for (let i = 0; i < lines.length; i++) {
				if (lines[i].includes('include ../../components/global/')) targetIndex = i;
			}
			if (targetIndex !== -1) {
				const indent = lines[targetIndex].match(/^(\s*)/)[0];
				lines.splice(targetIndex + 1, 0, `${indent}${includeStatement}`);
			} else {
				let mixinIndex = lines.findIndex((line) => line.includes('include ../../components/mixin.pug'));
				const indent = mixinIndex !== -1 ? lines[mixinIndex].match(/^(\s*)/)[0] : '\t';
				lines.splice(mixinIndex !== -1 ? mixinIndex + 1 : 4, 0, `${indent}${includeStatement}`);
			}
			fs.writeFileSync(layoutPath, lines.join('\n'));
			console.log(clc.cyan(`✓ Imported into _default.pug`));
		}
	}

	if (targetPages && targetPages.length > 0) {
		const includeStmt = `include ../components/global/${name}/${name}\n`;
		targetPages.forEach((pageFile) => {
			const pagePath = path.join('./src/pages', pageFile);
			writePageFile(pagePath, includeStmt);
		});
	}

	console.log(clc.green(`Done! Global Component [${name}] created successfully.`));
}

async function promptCreateComponent(initialName = null) {
	let compName = initialName;
	if (!compName) {
		const answer = await inquirer.prompt([
			{
				type: 'input',
				name: 'compName',
				message: clc.cyan('🧩 Enter Global Component name:'),
				validate: (input) => (input.trim() ? true : 'Name cannot be empty!'),
			},
		]);
		compName = answer.compName.trim();
	}

	const pages = getAvailablePages();

	const { importTarget } = await inquirer.prompt([
		{
			type: 'list',
			name: 'importTarget',
			message: clc.cyan(`Where do you want to import [${compName}]?`),
			choices: [
				{ name: '🌐 Global Layout (_default.pug - included on all pages)', value: 'default' },
				{ name: '📄 Specific Page(s) (choose from existing pages in src/pages/)', value: 'specific' },
				{ name: '🌐 + 📄 Both Global Layout and Specific Page(s)', value: 'both' },
				{ name: '🚫 Do not import (Create component files only)', value: 'none' },
			],
		},
	]);

	let selectedPages = [];
	if (importTarget === 'specific' || importTarget === 'both') {
		if (pages.length === 0) {
			console.log(clc.yellow('⚠️  No page files found in src/pages/ to import into.'));
		} else {
			const { chosenPages } = await inquirer.prompt([
				{
					type: 'checkbox',
					name: 'chosenPages',
					message: clc.cyan('Select page(s) to import into:'),
					choices: pages.map((p) => ({ name: `📄 ${p}`, value: p })),
					validate: (answer) => (answer.length > 0 ? true : 'Please select at least one page!'),
				},
			]);
			selectedPages = chosenPages;
		}
	}

	const importToDefault = importTarget === 'default' || importTarget === 'both';
	createComponent(compName, importToDefault, selectedPages);
}

async function createFolder(folderName, sectionName = null, category = null, targetPageFile = null) {
	const modulesPath = `./src/components/modules`;

	if (!fs.existsSync(modulesPath)) {
		fs.mkdirSync(modulesPath, { recursive: true });
		console.log(clc.yellow(`Created base module folder: ${modulesPath}`));
	}

	const defaultPath = `${modulesPath}/${folderName}`;
	const initialFile = `./src/pages`;
	const isHome = folderName.toLowerCase() === 'home';

	// Chức năng tạo nhanh (Shortcut)
	if (sectionName) {
		const sec = slugify(sectionName);
		let fileName, inc, secPath;

		if (targetPageFile) {
			fileName = targetPageFile;
			inc = `include ../components/modules/${folderName}${category ? `/${category}` : ''}/${sec}/${sec}\n`;
			secPath = `${defaultPath}${category ? `/${category}` : ''}/${sec}`;
		} else if (category === 'List') {
			fileName = `${folderName}List.pug`;
			inc = `include ../components/modules/${folderName}/List/${sec}/${sec}\n`;
			secPath = `${defaultPath}/List/${sec}`;
		} else if (category === 'Detail') {
			fileName = `${folderName}Detail.pug`;
			inc = `include ../components/modules/${folderName}/Detail/${sec}/${sec}\n`;
			secPath = `${defaultPath}/Detail/${sec}`;
		} else {
			fileName = isHome ? 'index.pug' : `${folderName}.pug`;
			inc = `include ../components/modules/${folderName}/${sec}/${sec}\n`;
			secPath = `${defaultPath}/${sec}`;
		}

		writePageFile(`${initialFile}/${fileName}`, inc);
		if (!fs.existsSync(defaultPath)) fs.mkdirSync(defaultPath, { recursive: true });
		if (category && !fs.existsSync(`${defaultPath}/${category}`)) {
			fs.mkdirSync(`${defaultPath}/${category}`, { recursive: true });
		}
		if (!fs.existsSync(secPath)) fs.mkdirSync(secPath, { recursive: true });

		writeModuleFiles(secPath, sec);

		console.log(
			clc.green(
				`Quick Create Done! Section [${sec}] added to module [${folderName}]${category ? ` -> ${category}` : ''}.`
			)
		);
		return;
	}

	const { answer } = await inquirer.prompt([
		{
			type: 'list',
			name: 'answer',
			message: clc.xterm(165)(`🤌  Select Option for [${folderName}]:`),
			choices: [
				{ name: '1. Single module (1 file PUG/SASS)', value: 1 },
				{ name: '2. Initialize Page & Module (Shell only)', value: 2 },
				{ name: '3. Multiple sections (Auto-numbering)', value: 3 },
				{ name: '4. List & Detail', value: 4 },
			],
		},
	]);

	if (answer === 1) {
		const fileName = isHome ? 'index.pug' : `${folderName}.pug`;
		const include = `include ../components/modules/${folderName}/${folderName}`;
		writePageFile(`${initialFile}/${fileName}`, include);

		if (!fs.existsSync(defaultPath)) fs.mkdirSync(defaultPath);
		writeModuleFiles(defaultPath, folderName);
		console.log(clc.green(`Done! Single module ${folderName} created.`));
	} else if (answer === 2) {
		const fileName = isHome ? 'index.pug' : `${folderName}.pug`;
		writePageFile(`${initialFile}/${fileName}`, '');
		if (!fs.existsSync(defaultPath)) fs.mkdirSync(defaultPath);
		console.log(clc.green(`Done! Page [${fileName}] and Module folder [${folderName}] initialized.`));
		console.log(clc.yellow(`Now use: npm run cli -- c ${folderName} <section-name> to add sections.`));
	} else if (answer === 3) {
		const { num } = await inquirer.prompt([
			{
				type: 'input',
				name: 'num',
				message: clc.blueBright('Number of sections:'),
				validate: (input) => (!isNaN(parseInt(input)) ? true : 'Please enter a number!'),
			},
		]);
		const n = parseInt(num, 10);
		const sections = [];
		for (let i = 1; i <= n; i++) sections.push(`${folderName}-${i}`);

		const fileName = isHome ? 'index.pug' : `${folderName}.pug`;
		let inc = '';
		sections.forEach((sec) => (inc += `include ../components/modules/${folderName}/${sec}/${sec}\n`));

		writePageFile(`${initialFile}/${fileName}`, inc);
		if (!fs.existsSync(defaultPath)) fs.mkdirSync(defaultPath);
		sections.forEach((sec) => {
			const secPath = `${defaultPath}/${sec}`;
			if (!fs.existsSync(secPath)) fs.mkdirSync(secPath);
			writeModuleFiles(secPath, sec);
		});
		console.log(clc.green(`Done! ${n} sections created with auto-numbering.`));
	} else if (answer === 4) {
		const { listType } = await inquirer.prompt([
			{
				type: 'list',
				name: 'listType',
				message: clc.cyan('Structure for List?'),
				choices: [
					{ name: '1. Single', value: '1' },
					{ name: '2. Multi (Auto-numbering)', value: '2' },
					{ name: '3. Multi (Custom names)', value: '3' },
				],
			},
		]);

		let listSections = [];
		if (listType === '2') {
			const { num } = await inquirer.prompt([
				{
					type: 'input',
					name: 'num',
					message: clc.cyan('Num sections for List:'),
					validate: (input) => (!isNaN(parseInt(input)) ? true : 'Please enter a number!'),
				},
			]);
			for (let i = 1; i <= parseInt(num, 10); i++) listSections.push(`${folderName}List-${i}`);
		} else if (listType === '3') {
			const { customNames } = await inquirer.prompt([
				{
					type: 'input',
					name: 'customNames',
					message: clc.cyan('Enter section names for List (comma separated):'),
					validate: (input) => (input.trim() ? true : 'Please enter at least one name!'),
				},
			]);
			listSections = customNames
				.split(',')
				.map((n) => slugify(n))
				.filter((n) => n);
		}

		const { detailType } = await inquirer.prompt([
			{
				type: 'list',
				name: 'detailType',
				message: clc.cyan('Structure for Detail?'),
				choices: [
					{ name: '1. Single', value: '1' },
					{ name: '2. Multi (Auto-numbering)', value: '2' },
					{ name: '3. Multi (Custom names)', value: '3' },
				],
			},
		]);

		let detailSections = [];
		if (detailType === '2') {
			const { num } = await inquirer.prompt([
				{
					type: 'input',
					name: 'num',
					message: clc.cyan('Num sections for Detail:'),
					validate: (input) => (!isNaN(parseInt(input)) ? true : 'Please enter a number!'),
				},
			]);
			for (let i = 1; i <= parseInt(num, 10); i++) detailSections.push(`${folderName}Detail-${i}`);
		} else if (detailType === '3') {
			const { customNames } = await inquirer.prompt([
				{
					type: 'input',
					name: 'customNames',
					message: clc.cyan('Enter section names for Detail (comma separated):'),
					validate: (input) => (input.trim() ? true : 'Please enter at least one name!'),
				},
			]);
			detailSections = customNames
				.split(',')
				.map((n) => slugify(n))
				.filter((n) => n);
		}

		const genInclude = (cat, type, sections) => {
			let str = '';
			if (type === '1') {
				str += `\n\tinclude ../components/modules/${folderName}/${cat}/${folderName}${cat}`;
			} else {
				sections.forEach(
					(sec) => (str += `\n\tinclude ../components/modules/${folderName}/${cat}/${sec}/${sec}`)
				);
			}
			return str;
		};

		writePageFile(`${initialFile}/${folderName}List.pug`, genInclude('List', listType, listSections));
		writePageFile(`${initialFile}/${folderName}Detail.pug`, genInclude('Detail', detailType, detailSections));

		if (!fs.existsSync(defaultPath)) fs.mkdirSync(defaultPath);
		[
			['List', listType, listSections],
			['Detail', detailType, detailSections],
		].forEach(([cat, type, sections]) => {
			const catPath = `${defaultPath}/${cat}`;
			if (!fs.existsSync(catPath)) fs.mkdirSync(catPath);
			if (type === '1') writeModuleFiles(catPath, `${folderName}${cat}`);
			else {
				sections.forEach((sec) => {
					const secPath = `${catPath}/${sec}`;
					if (!fs.existsSync(secPath)) fs.mkdirSync(secPath);
					writeModuleFiles(secPath, sec);
				});
			}
		});
		console.log(clc.green(`Done! List & Detail created.`));
	}
}

async function quickAddSection() {
	const pageFiles = getAvailablePages();
	if (pageFiles.length === 0) {
		console.log(clc.yellow('⚠️  No page files found in src/pages/'));
		return;
	}

	const { selectedPage } = await inquirer.prompt([
		{
			type: 'list',
			name: 'selectedPage',
			message: clc.cyan('Select target page file:'),
			choices: pageFiles,
		},
	]);

	const { secInput } = await inquirer.prompt([
		{
			type: 'input',
			name: 'secInput',
			message: clc.cyan(`Enter section name to add to ${selectedPage}:`),
			validate: (input) => (input.trim() ? true : 'Name cannot be empty!'),
		},
	]);

	let folderName = '';
	let selectedCat = null;

	if (selectedPage === 'index.pug') {
		folderName = 'Home';
	} else if (selectedPage.endsWith('List.pug')) {
		folderName = selectedPage.replace('List.pug', '');
		selectedCat = 'List';
	} else if (selectedPage.endsWith('Detail.pug')) {
		folderName = selectedPage.replace('Detail.pug', '');
		selectedCat = 'Detail';
	} else {
		folderName = selectedPage.replace('.pug', '');
	}

	await createFolder(folderName, secInput, selectedCat, selectedPage);
}

// ======================== DELETE HANDLERS ========================

async function promptDeletePage() {
	const pages = getAvailablePages();
	if (pages.length === 0) {
		console.log(clc.yellow('⚠️  No page files found in src/pages/'));
		return;
	}

	const { selectedPage } = await inquirer.prompt([
		{
			type: 'list',
			name: 'selectedPage',
			message: clc.cyan('📄 Select Page (.pug) to delete:'),
			choices: [
				...pages.map((p) => ({ name: `📄 ${p}`, value: p })),
				new inquirer.Separator(),
				{ name: '🔙 Cancel', value: '__cancel__' },
			],
		},
	]);

	if (selectedPage === '__cancel__') return;

	const pagePath = path.join('./src/pages', selectedPage);
	const baseName = selectedPage.replace(/\.pug$/i, '');

	let possibleModuleName = baseName === 'index' ? 'Home' : baseName.replace(/List$|Detail$/i, '');
	const modulePath = path.join('./src/components/modules', possibleModuleName);
	let deleteModuleToo = false;

	if (fs.existsSync(modulePath)) {
		const { confirmModule } = await inquirer.prompt([
			{
				type: 'confirm',
				name: 'confirmModule',
				message: clc.yellow(
					`Found associated Module folder [${possibleModuleName}]. Also delete this module folder?`
				),
				default: false,
			},
		]);
		deleteModuleToo = confirmModule;
	}

	const { confirmDelete } = await inquirer.prompt([
		{
			type: 'confirm',
			name: 'confirmDelete',
			message: clc.redBright(`Are you sure you want to permanently delete page [${selectedPage}]?`),
			default: false,
		},
	]);

	if (confirmDelete) {
		if (fs.existsSync(pagePath)) {
			fs.unlinkSync(pagePath);
			console.log(clc.green(`✓ Deleted Page: ${selectedPage}`));
		}
		if (deleteModuleToo && fs.existsSync(modulePath)) {
			deleteFolderRecursive(modulePath);
			removeModuleIncludeFromAllPages(possibleModuleName);
			console.log(clc.green(`✓ Deleted Module folder: ${possibleModuleName}`));
		}
	} else {
		console.log(clc.yellow('Cancelled deletion.'));
	}
}

async function promptDeleteModule() {
	const modules = getAvailableModules();
	if (modules.length === 0) {
		console.log(clc.yellow('⚠️  No module folders found in src/components/modules/'));
		return;
	}

	const { selectedModule } = await inquirer.prompt([
		{
			type: 'list',
			name: 'selectedModule',
			message: clc.cyan('📦 Select Module to delete:'),
			choices: [
				...modules.map((m) => ({ name: `📦 ${m}`, value: m })),
				new inquirer.Separator(),
				{ name: '🔙 Cancel', value: '__cancel__' },
			],
		},
	]);

	if (selectedModule === '__cancel__') return;

	const modulePath = path.join('./src/components/modules', selectedModule);
	const pagesDir = './src/pages';
	const relatedPages = [];
	const possiblePages = [
		`${selectedModule}.pug`,
		`${selectedModule.toLowerCase()}.pug`,
		`${selectedModule}List.pug`,
		`${selectedModule}Detail.pug`,
	];
	if (selectedModule.toLowerCase() === 'home') possiblePages.push('index.pug');

	possiblePages.forEach((p) => {
		if (fs.existsSync(path.join(pagesDir, p)) && !relatedPages.includes(p)) {
			relatedPages.push(p);
		}
	});

	let deletePages = false;
	if (relatedPages.length > 0) {
		const { confirmPages } = await inquirer.prompt([
			{
				type: 'confirm',
				name: 'confirmPages',
				message: clc.yellow(`Found related page file(s): [${relatedPages.join(', ')}]. Also delete them?`),
				default: true,
			},
		]);
		deletePages = confirmPages;
	}

	const { confirmDelete } = await inquirer.prompt([
		{
			type: 'confirm',
			name: 'confirmDelete',
			message: clc.redBright(`Are you sure you want to permanently delete Module [${selectedModule}]?`),
			default: false,
		},
	]);

	if (confirmDelete) {
		if (fs.existsSync(modulePath)) {
			deleteFolderRecursive(modulePath);
			console.log(clc.green(`✓ Deleted Module folder: ${selectedModule}`));
		}
		if (deletePages) {
			relatedPages.forEach((p) => {
				const pPath = path.join(pagesDir, p);
				if (fs.existsSync(pPath) && p !== 'index.pug') {
					fs.unlinkSync(pPath);
					console.log(clc.green(`✓ Deleted Page: ${p}`));
				}
			});
		}
		removeModuleIncludeFromAllPages(selectedModule);
	} else {
		console.log(clc.yellow('Cancelled deletion.'));
	}
}

async function promptDeleteSection() {
	const { method } = await inquirer.prompt([
		{
			type: 'list',
			name: 'method',
			message: clc.cyan('✂️  How do you want to select the Section to delete?'),
			choices: [
				{ name: '📄 1. By Page (Select a Page -> View & delete its included sections)', value: 'page' },
				{ name: '📦 2. By Module (Select a Module -> View & delete its section folders)', value: 'module' },
				new inquirer.Separator(),
				{ name: '🔙 Cancel', value: '__cancel__' },
			],
		},
	]);

	if (method === '__cancel__') return;

	if (method === 'page') {
		const pages = getAvailablePages();
		if (pages.length === 0) {
			console.log(clc.yellow('⚠️  No page files found in src/pages/'));
			return;
		}

		const { selectedPage } = await inquirer.prompt([
			{
				type: 'list',
				name: 'selectedPage',
				message: clc.cyan('📄 Select Page containing the section:'),
				choices: [
					...pages.map((p) => ({ name: `📄 ${p}`, value: p })),
					new inquirer.Separator(),
					{ name: '🔙 Cancel', value: '__cancel__' },
				],
			},
		]);

		if (selectedPage === '__cancel__') return;

		const sections = getSectionsFromPage(selectedPage);
		if (sections.length === 0) {
			console.log(clc.yellow(`⚠️  No section includes found in [${selectedPage}].`));
			return;
		}

		const { selectedSection } = await inquirer.prompt([
			{
				type: 'list',
				name: 'selectedSection',
				message: clc.cyan(`✂️  Select Section to remove from [${selectedPage}]:`),
				choices: [
					...sections.map((s, idx) => ({
						name: `${idx + 1}. ${s.label} (${s.rawLine})`,
						value: s,
					})),
					new inquirer.Separator(),
					{ name: '🔙 Cancel', value: '__cancel__' },
				],
			},
		]);

		if (selectedSection === '__cancel__') return;

		let deleteFolder = false;
		if (fs.existsSync(selectedSection.folderOnDisk)) {
			const { confirmFolder } = await inquirer.prompt([
				{
					type: 'confirm',
					name: 'confirmFolder',
					message: clc.yellow(`Also delete folder/files on disk [${selectedSection.folderOnDisk}]?`),
					default: true,
				},
			]);
			deleteFolder = confirmFolder;
		}

		const { confirmDelete } = await inquirer.prompt([
			{
				type: 'confirm',
				name: 'confirmDelete',
				message: clc.redBright(
					`Are you sure you want to delete section [${selectedSection.sectionName}] from [${selectedPage}]?`
				),
				default: false,
			},
		]);

		if (confirmDelete) {
			const pagePath = path.join('./src/pages', selectedPage);
			removeSectionIncludeFromPage(pagePath, selectedSection.moduleName, selectedSection.sectionName);
			if (deleteFolder && fs.existsSync(selectedSection.folderOnDisk)) {
				if (fs.lstatSync(selectedSection.folderOnDisk).isDirectory()) {
					deleteFolderRecursive(selectedSection.folderOnDisk);
				} else {
					fs.unlinkSync(selectedSection.folderOnDisk);
				}
				console.log(clc.green(`✓ Deleted folder on disk: ${selectedSection.folderOnDisk}`));
			}
			console.log(clc.green(`✓ Section [${selectedSection.sectionName}] removed successfully!`));
		} else {
			console.log(clc.yellow('Cancelled deletion.'));
		}
	} else if (method === 'module') {
		const modules = getAvailableModules();
		if (modules.length === 0) {
			console.log(clc.yellow('⚠️  No module folders found in src/components/modules/'));
			return;
		}

		const { selectedModule } = await inquirer.prompt([
			{
				type: 'list',
				name: 'selectedModule',
				message: clc.cyan('📦 Select Module containing the section:'),
				choices: [
					...modules.map((m) => ({ name: `📦 ${m}`, value: m })),
					new inquirer.Separator(),
					{ name: '🔙 Cancel', value: '__cancel__' },
				],
			},
		]);

		if (selectedModule === '__cancel__') return;

		const sections = getSectionsInModule(selectedModule);
		if (sections.length === 0) {
			console.log(clc.yellow(`⚠️  No section folders or files found in Module [${selectedModule}].`));
			return;
		}

		const { selectedSection } = await inquirer.prompt([
			{
				type: 'list',
				name: 'selectedSection',
				message: clc.cyan(`✂️  Select Section to delete from Module [${selectedModule}]:`),
				choices: [
					...sections.map((s, idx) => ({
						name: `${idx + 1}. ${s.label}`,
						value: s,
					})),
					new inquirer.Separator(),
					{ name: '🔙 Cancel', value: '__cancel__' },
				],
			},
		]);

		if (selectedSection === '__cancel__') return;

		const { confirmDelete } = await inquirer.prompt([
			{
				type: 'confirm',
				name: 'confirmDelete',
				message: clc.redBright(
					`Are you sure you want to permanently delete section [${selectedSection.sectionName}] in Module [${selectedModule}]?`
				),
				default: false,
			},
		]);

		if (confirmDelete) {
			if (fs.existsSync(selectedSection.folderOnDisk)) {
				if (selectedSection.isFile || !fs.lstatSync(selectedSection.folderOnDisk).isDirectory()) {
					fs.unlinkSync(selectedSection.folderOnDisk);
				} else {
					deleteFolderRecursive(selectedSection.folderOnDisk);
				}
				console.log(clc.green(`✓ Deleted Section folder: ${selectedSection.folderOnDisk}`));
			}

			const pages = getAvailablePages();
			pages.forEach((p) => {
				removeSectionIncludeFromPage(path.join('./src/pages', p), selectedModule, selectedSection.sectionName);
			});
			console.log(clc.green(`✓ Cleaned up section [${selectedSection.sectionName}] includes.`));
		} else {
			console.log(clc.yellow('Cancelled deletion.'));
		}
	}
}

async function promptDeleteComponent() {
	const components = getAvailableComponents();
	if (components.length === 0) {
		console.log(clc.yellow('⚠️  No global components found in src/components/global/'));
		return;
	}

	const { selectedComp } = await inquirer.prompt([
		{
			type: 'list',
			name: 'selectedComp',
			message: clc.cyan('🧩 Select Global Component to delete:'),
			choices: [
				...components.map((c) => ({ name: `🧩 ${c}`, value: c })),
				new inquirer.Separator(),
				{ name: '🔙 Cancel', value: '__cancel__' },
			],
		},
	]);

	if (selectedComp === '__cancel__') return;

	const compPath = path.join('./src/components/global', selectedComp);

	const { confirmDelete } = await inquirer.prompt([
		{
			type: 'confirm',
			name: 'confirmDelete',
			message: clc.redBright(`Are you sure you want to permanently delete Global Component [${selectedComp}]?`),
			default: false,
		},
	]);

	if (confirmDelete) {
		if (fs.existsSync(compPath)) {
			deleteFolderRecursive(compPath);
			console.log(clc.green(`✓ Deleted Global Component: ${selectedComp}`));
		}
		removeIncludeFromDefault(selectedComp);
		removeComponentIncludeFromAllPages(selectedComp);
	} else {
		console.log(clc.yellow('Cancelled deletion.'));
	}
}

async function promptDeleteManager() {
	const { deleteChoice } = await inquirer.prompt([
		{
			type: 'list',
			name: 'deleteChoice',
			message: clc.xterm(208)('🗑️  Select what you want to delete:'),
			choices: [
				{ name: '📄 1. Delete Page (.pug in src/pages/)', value: 'page' },
				{ name: '📦 2. Delete Module (folder in src/components/modules/)', value: 'module' },
				{ name: '✂️  3. Delete Section from Page / Module', value: 'section' },
				{ name: '🧩 4. Delete Global Component (src/components/global/)', value: 'component' },
				new inquirer.Separator(),
				{ name: '🔙 Back to Main Menu', value: 'back' },
			],
		},
	]);

	switch (deleteChoice) {
		case 'page':
			await promptDeletePage();
			break;
		case 'module':
			await promptDeleteModule();
			break;
		case 'section':
			await promptDeleteSection();
			break;
		case 'component':
			await promptDeleteComponent();
			break;
		case 'back':
		default:
			break;
	}
}

function deleteAction(name, isComponent, sectionName = null) {
	if (isComponent) {
		const compPath = `./src/components/global/${name}`;
		if (fs.existsSync(compPath)) {
			deleteFolderRecursive(compPath);
			removeIncludeFromDefault(name);
			removeComponentIncludeFromAllPages(name);
			console.log(clc.green(`✓ Deleted Component: ${name}`));
		} else {
			console.log(clc.red(`Error: Component ${name} not found.`));
		}
	} else {
		if (sectionName) {
			const sec = slugify(sectionName);
			const sectionPath = `./src/components/modules/${name}/${sec}`;
			if (fs.existsSync(sectionPath)) {
				deleteFolderRecursive(sectionPath);
				const isHome = name.toLowerCase() === 'home';
				const pagePath = isHome ? `./src/pages/index.pug` : `./src/pages/${name}.pug`;
				removeSectionIncludeFromPage(pagePath, name, sec);
				console.log(clc.green(`✓ Deleted Section [${sec}] from Module [${name}]`));
			} else {
				console.log(clc.red(`Error: Section ${sec} not found in Module ${name}.`));
			}
			return;
		}

		const modulePath = `./src/components/modules/${name}`;
		if (fs.existsSync(modulePath)) {
			deleteFolderRecursive(modulePath);
			const pages = [`${name}.pug`, `${name}List.pug`, `${name}Detail.pug`];
			pages.forEach((p) => {
				if (p && fs.existsSync(`./src/pages/${p}`) && p !== 'index.pug') {
					fs.unlinkSync(`./src/pages/${p}`);
					console.log(clc.yellow(`✓ Deleted Page: ${p}`));
				}
			});
			removeModuleIncludeFromAllPages(name);
			console.log(clc.green(`✓ Deleted Module: ${name}`));
		} else {
			console.log(clc.red(`Error: Module ${name} not found.`));
		}
	}
}

const args = process.argv.slice(2);
const command = args[0]; // c, d, cp, dp
const name = args[1];
const sectionName = args[2];

async function main() {
	if (!command) {
		const { action } = await inquirer.prompt([
			{
				type: 'list',
				name: 'action',
				message: clc.xterm(202)('🚀 What do you want to do?'),
				choices: [
					{ name: '📦 Create Module/Section', value: 'c' },
					{ name: '⚡ Quick Add: Section to Existing Page', value: 'qa' },
					{ name: '🧩 Create Global Component', value: 'cp' },
					{ name: '🗑️  Delete Manager (Page / Module / Section / Component)', value: 'd' },
					{ name: '⚡ Setup Tokens & Fonts (Convert Fonts + Sync Colors)', value: 'setupTokens' },
					{ name: '🚪 Exit', value: 'exit' },
				],
			},
		]);

		switch (action) {
			case 'c': {
				const { inputName } = await inquirer.prompt([
					{
						type: 'input',
						name: 'inputName',
						message: 'Enter Module name:',
						validate: (input) => (input.trim() ? true : 'Name cannot be empty!'),
					},
				]);
				await createFolder(inputName.trim());
				break;
			}
			case 'qa':
				await quickAddSection();
				break;
			case 'cp': {
				await promptCreateComponent();
				break;
			}
			case 'd':
				await promptDeleteManager();
				break;
			case 'setupTokens':
				await require('./setupTokens.js').run();
				break;
			case 'exit':
			default:
				break;
		}
	} else {
		switch (command.toLowerCase()) {
			case 'c':
			case 'create':
				if (!name) {
					const { inputName } = await inquirer.prompt([
						{
							type: 'input',
							name: 'inputName',
							message: 'Enter Module name:',
							validate: (input) => (input.trim() ? true : 'Name cannot be empty!'),
						},
					]);
					await createFolder(inputName.trim());
				} else {
					createFolder(name, sectionName);
				}
				break;
			case 'qa':
			case 'quick-add':
				await quickAddSection();
				break;
			case 'clist':
			case 'c-list':
				createFolder(name, sectionName, 'List');
				break;
			case 'cdetail':
			case 'c-detail':
				createFolder(name, sectionName, 'Detail');
				break;
			case 'd':
			case 'delete':
			case 'del':
				if (!name) {
					await promptDeleteManager();
				} else {
					deleteAction(name, false, sectionName);
				}
				break;
			case 'cp':
			case 'component':
				await promptCreateComponent(name);
				break;
			case 'dp':
			case 'del-comp':
				if (!name) {
					await promptDeleteComponent();
				} else {
					deleteAction(name, true);
				}
				break;
			case 'fonts':
			case 'convert-fonts':
				await require('./convertFonts.js').run();
				break;
			case 'tokens':
			case 'setup-tokens':
				await require('./setupTokens.js').run();
				break;
			case 'colors':
			case 'import-colors':
				await require('./importFigmaColors.js').run();
				break;
			default:
				console.log(clc.red(`Error: Unknown command [${command}]`));
		}
	}
}

main().catch((err) => {
	console.error(clc.red('Error:'), err);
});
