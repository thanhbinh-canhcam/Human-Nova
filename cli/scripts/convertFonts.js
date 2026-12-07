const fs = require('fs');
const path = require('path');
const inquirer = require('inquirer');
const { URL } = require('url');

// Đường dẫn file đầu vào và đầu ra
const inputPath = fs.existsSync(path.resolve(__dirname, '../inputs/fonts_input.css'))
	? path.resolve(__dirname, '../inputs/fonts_input.css')
	: fs.existsSync(path.resolve(__dirname, 'inputs/fonts_input.css'))
		? path.resolve(__dirname, 'inputs/fonts_input.css')
		: path.resolve(__dirname, '../fonts_input.css');

const outputPath = path.resolve(__dirname, '../../src/components/_core/_fonts.sass');
const tailwindConfigPath = path.resolve(__dirname, '../../tailwind.config.js');
const pugPath = path.resolve(__dirname, '../../src/pages/_layout/_default.pug');

async function run() {
	if (!fs.existsSync(inputPath)) {
		console.log(
			'❌ Lỗi: Vui lòng dán mã CSS hoặc thẻ <link> Google Fonts vào file cli/inputs/fonts_input.css trước.'
		);
		return;
	}
	try {
		const cssContent = fs.readFileSync(inputPath, 'utf8');
		// Trích xuất cấu hình @heading và @body từ comment đầu file fonts_input.css
		const headingDirective = cssContent.match(/@heading\s*:\s*([^\r\n*]+)/i);
		const bodyDirective = cssContent.match(/@body\s*:\s*([^\r\n*]+)/i);
		const configuredHeading = headingDirective ? headingDirective[1].trim() : null;
		const configuredBody = bodyDirective ? bodyDirective[1].trim() : null;
		const existingContent = fs.existsSync(outputPath) ? fs.readFileSync(outputPath, 'utf8') : '';

		// 1. Phân tích Google Fonts (nếu có dạng thẻ <link>)
		// Regex tìm các link stylesheet trỏ tới google fonts
		const googleFontLinkRegex = /<link\s+[^>]*href=["'](https:\/\/fonts\.googleapis\.com\/css2\?[^"']+)["'][^>]*>/g;
		let googleMatch;
		const googleFontLinks = [];
		const detectedFontFamilies = new Set();

		while ((googleMatch = googleFontLinkRegex.exec(cssContent)) !== null) {
			const url = googleMatch[1];
			googleFontLinks.push(url);

			try {
				const parsedUrl = new URL(url);
				const familyParams = parsedUrl.searchParams.getAll('family');
				familyParams.forEach((f) => {
					// family có dạng: "Roboto:wght@400;700" hoặc "Plus+Jakarta+Sans:ital,wght@0,400;1,700"
					const familyName = f.split(':')[0].replace(/\+/g, ' ');
					if (familyName) detectedFontFamilies.add(familyName);
				});
			} catch (e) {
				// Bỏ qua lỗi parse URL
			}
		}

		// 2. Chuyển đổi CSS @font-face sang SASS
		// Tách từng block @font-face { ... }
		const fontFaceRegex = /@font-face\s*\{([^}]+)\}/gi;
		let match;
		let sassOutput = '';
		let localCount = 0;

		while ((match = fontFaceRegex.exec(cssContent)) !== null) {
			const body = match[1];
			// Tách các property theo dấu chấm phẩy
			const declarations = body
				.split(';')
				.map((d) => d.trim())
				.filter(Boolean);

			sassOutput += '@font-face\n';
			declarations.forEach((decl) => {
				const colonIdx = decl.indexOf(':');
				if (colonIdx === -1) return;
				const prop = decl.slice(0, colonIdx).trim().toLowerCase();
				let val = decl
					.slice(colonIdx + 1)
					.trim()
					.replace(/\s+/g, ' ');

				if (prop === 'font-family') {
					const fontName = val.replace(/['"]/g, '');
					if (fontName) detectedFontFamilies.add(fontName);
				}

				if (prop === 'src') {
					// Chuẩn hóa url: nếu url trỏ tới woff/woff2 thì trỏ về ../fonts/
					val = val.replace(
						/url\(['"]?(?:(?:\.\/|\.\.\/)*(?:assets\/)?fonts\/)?([^'")]+)['"]?\)/gi,
						"url('../fonts/$1')"
					);
				}

				sassOutput += `\t${prop}: ${val}\n`;
			});
			sassOutput += '\n';
			localCount++;
		}

		console.log('\n=============================================');
		console.log('🎉 KẾT QUẢ PHÂN TÍCH FONT:');
		console.log(`- Google Font Links tìm thấy: ${googleFontLinks.length}`);
		console.log(`- Local @font-face tìm thấy: ${localCount}`);
		console.log(`- Danh sách Font Family nhận diện được: [ ${Array.from(detectedFontFamilies).join(', ')} ]`);
		console.log('=============================================\n');

		// 3. Xử lý Google Fonts vào layout Pug
		if (googleFontLinks.length > 0) {
			const { importGoogleFonts } = await inquirer.prompt([
				{
					type: 'confirm',
					name: 'importGoogleFonts',
					message: `Bạn có muốn tự động chèn các thẻ Google Fonts này vào _default.pug không?`,
					default: true,
				},
			]);

			if (importGoogleFonts && fs.existsSync(pugPath)) {
				let pugContent = fs.readFileSync(pugPath, 'utf8');

				// Chuẩn bị đoạn Pug chèn Google Fonts
				let pugTags = '';
				googleFontLinks.forEach((link) => {
					// Thêm preconnect nếu chưa có
					if (!pugContent.includes('fonts.googleapis.com')) {
						pugTags += `\t\tlink(rel="preconnect" href="https://fonts.googleapis.com")\n`;
						pugTags += `\t\tlink(rel="preconnect" href="https://fonts.gstatic.com" crossorigin)\n`;
					}
					// Tạo thẻ link pug
					// Bỏ qua nếu link này đã được chèn trước đó
					if (!pugContent.includes(link)) {
						pugTags += `\t\tlink(rel="stylesheet" href="${link}")\n`;
					}
				});

				if (pugTags) {
					// Chèn trước thẻ title hoặc sau meta viewport
					if (pugContent.includes('title')) {
						pugContent = pugContent.replace(/(\n\t\ttitle)/, `\n${pugTags}$1`);
					} else {
						pugContent = pugContent.replace(/head\s*\n/, `head\n${pugTags}`);
					}

					fs.writeFileSync(pugPath, pugContent, 'utf8');
					console.log('✅ Đã chèn liên kết Google Fonts vào _default.pug thành công!');
				} else {
					console.log('ℹ️ Các liên kết Google Fonts đã tồn tại trong _default.pug.');
				}
			}
		}

		// 4. Ghi SASS @font-face vào _fonts.sass
		if (sassOutput.trim()) {
			const { writeSass } = await inquirer.prompt([
				{
					type: 'confirm',
					name: 'writeSass',
					message: `Bạn có muốn ghi ${localCount} font-face vào _fonts.sass không?`,
					default: true,
				},
			]);

			if (writeSass) {
				const separator = '\n// --- CONVERTED FONTS ---\n';
				let finalContent = existingContent;
				if (!finalContent.includes('// --- CONVERTED FONTS ---')) {
					finalContent += separator;
				} else {
					// Nếu đã có block CONVERTED FONTS thì ghi đè phần sau block đó
					finalContent = finalContent.split('// --- CONVERTED FONTS ---')[0] + separator;
				}
				finalContent += sassOutput;

				fs.writeFileSync(outputPath, finalContent, 'utf8');
				console.log(`✅ Đã thêm ${localCount} font-face vào _fonts.sass thành công!`);
			}
		}

		// 5. Cấu hình TailwindCSS fontFamily
		const FONT_SLOTS = ['primary', 'secondary', 'tertiary', 'quaternary', 'quinary', 'senary'];
		const fontList = Array.from(detectedFontFamilies);

		if (fontList.length > 0 && fs.existsSync(tailwindConfigPath)) {
			console.log('📌 Danh sách font nhận diện được:');
			fontList.forEach((f, idx) => {
				const slotName = FONT_SLOTS[idx] || `font-${idx + 1}`;
				console.log(`   ${idx + 1}. [${slotName}] -> "${f}"`);
			});

			const { configMode } = await inquirer.prompt([
				{
					type: 'list',
					name: 'configMode',
					message: 'Bạn muốn cấu hình các font này vào tailwind.config.js như thế nào?',
					choices: [
						{
							name: `⚡ Tự động gán theo thứ tự nhận diện (${fontList
								.slice(0, 4)
								.map((f, i) => `${FONT_SLOTS[i] || `font-${i + 1}`}: "${f}"`)
								.join(', ')}${fontList.length > 4 ? '...' : ''})`,
							value: 'auto',
						},
						{
							name: '🎯 Tùy chọn thủ công từng font (Primary, Secondary, Tertiary...)',
							value: 'manual',
						},
						{
							name: '❌ Bỏ qua (không thay đổi tailwind.config.js)',
							value: 'skip',
						},
					],
					default: 'auto',
				},
			]);

			if (configMode !== 'skip') {
				const fontAssignments = {};

				if (configMode === 'auto') {
					fontList.forEach((font, idx) => {
						const slot = FONT_SLOTS[idx] || `font${idx + 1}`;
						fontAssignments[slot] = font;
					});
				} else {
					const choices = fontList.map((f) => ({ name: f, value: f }));
					choices.push({ name: '[Không thay đổi / Bỏ qua]', value: null });

					const slotCount = Math.max(3, Math.min(fontList.length, FONT_SLOTS.length));
					for (let i = 0; i < slotCount; i++) {
						const slot = FONT_SLOTS[i] || `font${i + 1}`;
						const slotLabel = slot.charAt(0).toUpperCase() + slot.slice(1);
						const { selected } = await inquirer.prompt([
							{
								type: 'list',
								name: 'selected',
								message: `Chọn font làm ${slotLabel} Font:`,
								choices: choices,
								default: fontList[i] || null,
							},
						]);
						if (selected) {
							fontAssignments[slot] = selected;
						}
					}
				}

				let tailwindContent = fs.readFileSync(tailwindConfigPath, 'utf8');
				let updatedCount = 0;

				for (const [slot, fontName] of Object.entries(fontAssignments)) {
					if (!fontName) continue;
					const formattedVal =
						fontName.includes(' ') && !fontName.startsWith('"') && !fontName.startsWith("'")
							? `'"${fontName}"'`
							: `'${fontName}'`;

					// 1. Kiểm tra xem slot đã tồn tại trong fontFamily chưa
					const slotRegex = new RegExp(`(${slot}:\\s*\\[)[^\\]]+(\\])`, 'm');
					if (slotRegex.test(tailwindContent)) {
						tailwindContent = tailwindContent.replace(slotRegex, `$1${formattedVal}, 'sans-serif'$2`);
						console.log(`✅ Đã cập nhật ${slot.toUpperCase()} Font thành: "${fontName}"`);
						updatedCount++;
					} else {
						// 2. Nếu slot chưa có, tự động sinh thêm sau slot trước đó hoặc trong block fontFamily
						let inserted = false;
						const slotIdx = FONT_SLOTS.indexOf(slot);
						if (slotIdx > 0) {
							for (let prevIdx = slotIdx - 1; prevIdx >= 0; prevIdx--) {
								const prevSlot = FONT_SLOTS[prevIdx];
								const prevRegex = new RegExp(`(${prevSlot}:\\s*\\[[^\\]]+\\],?)`, 'm');
								if (prevRegex.test(tailwindContent)) {
									tailwindContent = tailwindContent.replace(
										prevRegex,
										`$1\n\t\t\t${slot}: [${formattedVal}, 'sans-serif'],`
									);
									inserted = true;
									break;
								}
							}
						}

						if (!inserted) {
							const ffRegex = /(fontFamily:\s*\{)/m;
							if (ffRegex.test(tailwindContent)) {
								tailwindContent = tailwindContent.replace(
									ffRegex,
									`$1\n\t\t\t${slot}: [${formattedVal}, 'sans-serif'],`
								);
								inserted = true;
							}
						}

						if (inserted) {
							console.log(`✨ Đã tự động sinh thêm ${slot.toUpperCase()} Font thành: "${fontName}"`);
							updatedCount++;
						} else {
							console.warn(`⚠️ Không thể tự động chèn ${slot} vào tailwind.config.js`);
						}
					}
				}

				if (updatedCount > 0) {
					fs.writeFileSync(tailwindConfigPath, tailwindContent, 'utf8');
					console.log('🎉 Cập nhật tailwind.config.js thành công!');
				}
			}
		}

		console.log('\n✨ Tất cả tác vụ hoàn tất!');
	} catch (error) {
		console.error('❌ Có lỗi xảy ra trong quá trình xử lý font:', error);
	}
}

if (require.main === module) {
	run();
}

module.exports = { run };
