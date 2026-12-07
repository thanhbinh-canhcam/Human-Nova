const fs = require('fs');
const https = require('https');
const path = require('path');
const { execFileSync } = require('child_process');
const chalk = require('chalk');

const DEFAULT_MODELS = ['gemini-flash-lite-latest', 'gemini-2.5-flash', 'gemini-3.8-flash'];
const GROQ_DEFAULT_MODELS = ['openai/gpt-oss-120b', 'openai/gpt-oss-20b', 'qwen/qwen3.8-27b'];

function readEnvVar(name) {
	const envPath = path.resolve(process.cwd(), '.env');
	if (fs.existsSync(envPath)) {
		try {
			const content = fs.readFileSync(envPath, 'utf-8');
			const m = content.match(new RegExp(`^\\s*${name}\\s*=\\s*["']?([^"'\\r\\n]+)["']?`, 'm'));
			if (m && m[1].trim()) return m[1].trim();
		} catch (e) {
			// Ignore .env read errors
		}
	}
	if (process.env[name]) return process.env[name].trim();
	return null;
}

function getGeminiApiKeys() {
	const rawList = [readEnvVar('GEMINI_API_KEYS'), readEnvVar('GEMINI_API_KEY')].filter(Boolean).join(',');
	const keys = rawList
		.split(/[\s,;]+/)
		.map((k) => k.trim())
		.filter(Boolean);
	return Array.from(new Set(keys));
}

function getGroqApiKeys() {
	const rawList = [readEnvVar('GROQ_API_KEYS'), readEnvVar('GROQ_API_KEY')].filter(Boolean).join(',');
	const keys = rawList
		.split(/[\s,;]+/)
		.map((k) => k.trim())
		.filter(Boolean);
	return Array.from(new Set(keys));
}

function getGeminiApiKey() {
	return getGeminiApiKeys()[0] || null;
}

function postGroqRequest(model, apiKey, prompt, maxOutputTokens = 700) {
	return new Promise((resolve) => {
		const payload = {
			model,
			messages: [{ role: 'user', content: prompt }],
			temperature: 0.2,
			max_tokens: Math.max(maxOutputTokens, 512),
		};
		if (model.startsWith('openai/gpt-oss')) {
			payload.reasoning_effort = 'low';
		}
		const body = JSON.stringify(payload);
		const req = https.request(
			'https://api.groq.com/openai/v1/chat/completions',
			{
				method: 'POST',
				timeout: 20000,
				headers: {
					'Content-Type': 'application/json',
					Authorization: `Bearer ${apiKey}`,
					'Content-Length': Buffer.byteLength(body),
				},
			},
			(res) => {
				let data = '';
				res.on('data', (chunk) => (data += chunk));
				res.on('end', () => {
					try {
						const json = JSON.parse(data || '{}');
						if (res.statusCode >= 200 && res.statusCode < 300) {
							const rawText = json.choices && json.choices[0] && json.choices[0].message && json.choices[0].message.content;
							const text = (rawText || '').trim();
							if (!text) {
								return resolve({ ok: false, statusCode: 500, reason: 'Empty content from model', model });
							}
							return resolve({ ok: true, statusCode: res.statusCode, text, model });
						}
						const errMsg = (json.error && json.error.message) || `HTTP ${res.statusCode}`;
						resolve({ ok: false, statusCode: res.statusCode, reason: errMsg, model });
					} catch (e) {
						resolve({ ok: false, statusCode: res.statusCode, reason: `Invalid JSON: ${e.message}`, model });
					}
				});
			}
		);
		req.on('error', (err) => resolve({ ok: false, statusCode: 0, reason: err.message, model }));
		req.on('timeout', () => {
			req.destroy();
			resolve({ ok: false, statusCode: 408, reason: 'Request timeout (20000ms)', model });
		});
		req.write(body);
		req.end();
	});
}

async function callGroq({ prompt, maxOutputTokens = 700, models = GROQ_DEFAULT_MODELS }) {
	const apiKeys = getGroqApiKeys();
	if (apiKeys.length === 0) {
		return { ok: false, fallback: true, reason: 'Chưa cấu hình GROQ_API_KEY hoặc GROQ_API_KEYS trong .env.' };
	}

	let lastReason = 'Unknown error';
	for (let kIdx = 0; kIdx < apiKeys.length; kIdx++) {
		const apiKey = apiKeys[kIdx];
		for (const model of models) {
			const res = await postGroqRequest(model, apiKey, prompt, maxOutputTokens);
			if (res.ok && res.text) {
				return { ok: true, fallback: false, text: res.text, model: `groq/${res.model}`, keyIndex: kIdx + 1 };
			}
			lastReason = `[Groq Key #${kIdx + 1} • ${model}] ${res.reason}`;
			if ([401, 403].includes(res.statusCode)) break;
			if (![400, 404, 408, 429, 500, 503].includes(res.statusCode)) {
				return { ok: false, fallback: true, reason: lastReason };
			}
		}
	}
	return { ok: false, fallback: true, reason: lastReason };
}

function postGeminiRequest(model, apiKey, payload) {
	return new Promise((resolve) => {
		const body = JSON.stringify(payload);
		const req = https.request(
			`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
			{
				method: 'POST',
				timeout: 20000,
				headers: {
					'Content-Type': 'application/json',
					'x-goog-api-key': apiKey,
					'Content-Length': Buffer.byteLength(body),
				},
			},
			(res) => {
				let data = '';
				res.on('data', (chunk) => (data += chunk));
				res.on('end', () => {
					try {
						const json = JSON.parse(data || '{}');
						if (res.statusCode >= 200 && res.statusCode < 300) {
							const text =
								json.candidates &&
								json.candidates[0] &&
								json.candidates[0].content &&
								Array.isArray(json.candidates[0].content.parts)
									? json.candidates[0].content.parts.map((p) => p.text || '').join('')
									: '';
							return resolve({ ok: true, statusCode: res.statusCode, text: text.trim(), model });
						}
						const errMsg = (json.error && json.error.message) || `HTTP ${res.statusCode}`;
						resolve({ ok: false, statusCode: res.statusCode, reason: errMsg, model });
					} catch (e) {
						resolve({ ok: false, statusCode: res.statusCode, reason: `Invalid JSON: ${e.message}`, model });
					}
				});
			}
		);
		req.on('error', (err) => resolve({ ok: false, statusCode: 0, reason: err.message, model }));
		req.on('timeout', () => {
			req.destroy();
			resolve({ ok: false, statusCode: 408, reason: 'Request timeout (20000ms)', model });
		});
		req.write(body);
		req.end();
	});
}

/**
 * Call Gemini Free API with multi-key + multi-model fallback; falls back to main IDE model if all exhausted.
 */
async function callGemini({ prompt, imagePaths = [], maxOutputTokens = 700, models = DEFAULT_MODELS }) {
	const apiKeys = getGeminiApiKeys();
	if (apiKeys.length === 0) {
		return { ok: false, fallback: true, reason: 'Chưa cấu hình GEMINI_API_KEY hoặc GEMINI_API_KEYS trong .env.' };
	}

	const parts = [{ text: prompt }];
	for (const imgPath of imagePaths) {
		if (imgPath && fs.existsSync(imgPath)) {
			const ext = path.extname(imgPath).toLowerCase();
			const mimeType = ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : 'image/png';
			parts.push({
				inlineData: {
					mimeType,
					data: fs.readFileSync(imgPath).toString('base64'),
				},
			});
		}
	}

	const payload = {
		contents: [{ parts }],
		generationConfig: {
			temperature: 0.2,
			maxOutputTokens,
		},
	};

	let lastReason = 'Unknown error';
	for (let kIdx = 0; kIdx < apiKeys.length; kIdx++) {
		const apiKey = apiKeys[kIdx];
		for (const model of models) {
			const res = await postGeminiRequest(model, apiKey, payload);
			if (res.ok && res.text) {
				return { ok: true, fallback: false, text: res.text, model: res.model, keyIndex: kIdx + 1 };
			}
			lastReason = `[Key #${kIdx + 1} • ${model}] ${res.reason}`;
			// Auth error (401/403) -> skip remaining models on this key and rotate to next key
			if ([401, 403].includes(res.statusCode)) {
				break;
			}
			// Non-retryable client error (e.g. 400 bad request) -> stop immediately
			if (![404, 408, 429, 500, 503].includes(res.statusCode)) {
				// Text-only fallback to Groq when Gemini is unavailable/exhausted
	if (imagePaths.length === 0 && getGroqApiKeys().length > 0) {
		const groqRes = await callGroq({ prompt, maxOutputTokens });
		if (groqRes.ok) return groqRes;
		lastReason = `${lastReason} | ${groqRes.reason}`;
	}

	return { ok: false, fallback: true, reason: lastReason };
			}
		}
	}

	// Text-only fallback to Groq when Gemini is unavailable/exhausted
	if (imagePaths.length === 0 && getGroqApiKeys().length > 0) {
		const groqRes = await callGroq({ prompt, maxOutputTokens });
		if (groqRes.ok) return groqRes;
		lastReason = `${lastReason} | ${groqRes.reason}`;
	}

	return { ok: false, fallback: true, reason: lastReason };
}

async function runDiffAudit(targetArg) {
	const diffDir = path.resolve(process.cwd(), 'diff');
	const singleImg = targetArg ? path.resolve(process.cwd(), targetArg) : null;
	if (singleImg && fs.existsSync(singleImg)) {
		console.log(chalk.blue('[Gemini Free • Responsive Audit] Đang phân tích ảnh chụp trình duyệt...'));
		const res = await callGemini({
			prompt:
				'Inspect this browser UI screenshot for layout, alignment, overlap, clipping, spacing, and typography issues. ' +
				'List 3 to 5 concrete CSS/SASS fixes in Vietnamese, ultra-concise bullet points.',
			imagePaths: [singleImg],
			maxOutputTokens: 500,
		});

		if (!res.ok) {
			console.log(chalk.yellow(`[Gemini Free Fallback] ${res.reason} ➔ Chuyển về AI gốc tự kiểm tra ảnh.`));
			return;
		}

		if (!fs.existsSync(diffDir)) fs.mkdirSync(diffDir, { recursive: true });
		const notePath = path.join(diffDir, 'ai-diff-notes.md');
		fs.writeFileSync(notePath, `# Gemini Free UI Audit Notes (${res.model})\n\n${res.text}\n`, 'utf-8');
		console.log(chalk.green(`\n✔ [${res.model}] Phân tích xong (đã lưu diff/ai-diff-notes.md):\n`));
		console.log(res.text + '\n');
		return;
	}

	const mockup = path.join(diffDir, 'figma-mockup.png');
	const browser = path.join(diffDir, 'browser-screenshot.png');
	const diffImg = path.join(diffDir, 'diff.png');

	const images = [mockup, browser, diffImg].filter((p) => fs.existsSync(p));
	if (images.length < 2) {
		console.log(
			chalk.yellow(
				'[Gemini Diff Audit] Cần ít nhất figma-mockup.png và browser-screenshot.png trong diff/, hoặc truyền đường dẫn 1 ảnh chụp trình duyệt.'
			)
		);
		return;
	}

	console.log(
		chalk.blue('[Gemini Free • Vision Audit] Đang phân tích sai lệch UI để tiết kiệm vision token cho AI chính...')
	);
	const res = await callGemini({
		prompt:
			'Compare the Figma mockup, browser screenshot, and pixelmatch diff image. ' +
			'List 3 to 5 concrete CSS/SASS fixes (spacing, font-size, line-height, color, alignment, width) in Vietnamese, ultra-concise bullet points.',
		imagePaths: images,
		maxOutputTokens: 500,
	});

	if (!res.ok) {
		console.log(chalk.yellow(`[Gemini Free Fallback] ${res.reason} ➔ Chuyển về AI gốc tự kiểm tra diff/diff.png.`));
		return;
	}

	const notePath = path.join(diffDir, 'ai-diff-notes.md');
	fs.writeFileSync(notePath, `# Gemini Free UI Diff Notes (${res.model})\n\n${res.text}\n`, 'utf-8');
	console.log(chalk.green(`\n✔ [${res.model}] Phân tích xong (đã lưu diff/ai-diff-notes.md):\n`));
	console.log(res.text + '\n');
}

async function runGroupSections(targetArg) {
	const cacheRoots = [path.resolve(process.cwd(), '.cache/figma'), path.resolve(process.cwd(), '.agent/cache/figma')];
	let sectionsPath = targetArg && fs.existsSync(targetArg) ? targetArg : null;
	if (!sectionsPath && targetArg) {
		for (const root of cacheRoots) {
			const candidate = path.join(root, targetArg, 'sections.json');
			if (fs.existsSync(candidate)) {
				sectionsPath = candidate;
				break;
			}
		}
	}

	if (!sectionsPath) {
		console.log(
			chalk.yellow(
				'[Gemini Group] Không tìm thấy file sections.json. Hãy truyền <cacheKey> hoặc đường dẫn sections.json.'
			)
		);
		return;
	}

	const sections = JSON.parse(fs.readFileSync(sectionsPath, 'utf-8'));
	console.log(chalk.blue(`[Gemini Free] Đang gom ${sections.length} node con thành các section logic...`));
	const res = await callGemini({
		prompt:
			'Given these top-level Figma page nodes sorted top-to-bottom (id, name, width, height, y), ' +
			'group fragmented layers into logical web sections (e.g. Header, Hero, Service-1, CTA, Footer) ' +
			'and output a concise Markdown checklist with suggested module names and the exact node IDs in each group.\n\n' +
			JSON.stringify(sections),
		maxOutputTokens: 800,
	});

	if (!res.ok) {
		console.log(
			chalk.yellow(`[Gemini Free Fallback] ${res.reason} ➔ Dùng danh sách sections.md thô cho AI gốc xử lý.`)
		);
		return;
	}

	const sectionsMdPath = path.join(path.dirname(sectionsPath), 'sections.md');
	const block = `\n\n## Grouped Sequential Plan (Generated by ${res.model})\n\n${res.text}\n`;
	if (fs.existsSync(sectionsMdPath)) {
		fs.appendFileSync(sectionsMdPath, block, 'utf-8');
	}
	console.log(
		chalk.green(
			`\n✔ [${res.model}] Đã gom nhóm section và nối vào ${path.relative(process.cwd(), sectionsMdPath)}:\n`
		)
	);
	console.log(res.text + '\n');
}

async function runAiCommit() {
	let diffStat = '';
	let diffBody = '';
	try {
		diffStat = execFileSync('git', ['diff', '--cached', '--stat'], { encoding: 'utf8' }).trim();
		diffBody = execFileSync('git', ['diff', '--cached'], { encoding: 'utf8' }).trim();
		if (!diffStat) {
			diffStat = execFileSync('git', ['diff', '--stat'], { encoding: 'utf8' }).trim();
			diffBody = execFileSync('git', ['diff'], { encoding: 'utf8' }).trim();
		}
	} catch (e) {
		console.log(chalk.yellow(`[AI Commit] Không đọc được git diff: ${e.message}`));
		return;
	}

	if (!diffStat && !diffBody) {
		console.log(chalk.gray('[AI Commit] Working tree sạch, không có thay đổi để tạo commit message.'));
		return;
	}

	const prompt = [
		'Generate a concise Conventional Commit message (English, 1-line title <= 72 chars + optional 2-3 short bullets) for this git diff.',
		'Output ONLY the commit message text, no markdown fences.',
		`\n[GIT DIFF STAT]\n${diffStat}\n\n[GIT DIFF SNIPPET]\n${diffBody.slice(0, 4000)}`,
	].join('\n');

	const res = getGroqApiKeys().length > 0
		? await callGroq({ prompt, maxOutputTokens: 256 })
		: await callGemini({ prompt, maxOutputTokens: 256 });

	if (!res.ok) {
		console.log(chalk.yellow(`[AI Commit Fallback] ${res.reason}`));
		return;
	}
	console.log(chalk.green(`\n✔ [${res.model}] Suggested Commit Message:\n`));
	console.log(res.text + '\n');
}

async function main() {
	const args = process.argv.slice(2);
	if (args.includes('--ping')) {
		const totalKeys = getGeminiApiKeys().length;
		const res = await callGemini({ prompt: 'Reply with OK only.', maxOutputTokens: 256 });
		if (res.ok) {
			console.log(
				chalk.green(`✔ Free API Ready (${res.model}, Key #${res.keyIndex}/${totalKeys}): ${res.text}`)
			);
		} else {
			console.log(chalk.yellow(`⚠ Gemini Free Fallback (${res.reason}) ➔ Khi hết lượt sẽ tự quay về model gốc.`));
		}
		if (getGroqApiKeys().length > 0) {
			const groqRes = await callGroq({ prompt: 'Reply with OK only.', maxOutputTokens: 64 });
			if (groqRes.ok) {
				console.log(chalk.green(`✔ Groq Free API Ready (${groqRes.model}, Key #${groqRes.keyIndex}): ${groqRes.text}`));
			} else {
				console.log(chalk.yellow(`⚠ Groq Free Fallback (${groqRes.reason})`));
			}
		}
		return;
	}

	if (args.includes('--diff')) {
		const target = args.find((a) => !a.startsWith('--'));
		await runDiffAudit(target);
		return;
	}

	if (args.includes('--group')) {
		const target = args.find((a) => !a.startsWith('--'));
		await runGroupSections(target);
		return;
	}

	if (args.includes('--commit')) {
		await runAiCommit();
		return;
	}

	console.log(chalk.cyan('Usage:'));
	console.log('  node cli/scripts/geminiHelper.js --ping');
	console.log('  node cli/scripts/geminiHelper.js --diff [optional-screenshot-path]');
	console.log('  node cli/scripts/geminiHelper.js --group <cacheKey>');
	console.log('  node cli/scripts/geminiHelper.js --commit');
}

if (require.main === module) {
	main();
}

module.exports = { callGemini, callGroq, getGeminiApiKey, getGeminiApiKeys, getGroqApiKeys };
