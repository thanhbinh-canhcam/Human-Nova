const fs = require('fs');
const http = require('http');
const https = require('https');
const path = require('path');
const Table = require('cli-table3');
const chalk = require('chalk');
const { compressImageFile, compressDirectory, formatBytes } = require('./compressImages');

const CACHE_ROOT = path.resolve(process.cwd(), '.cache/figma');
const LEGACY_CACHE_ROOT = path.resolve(process.cwd(), '.agent/cache/figma');
const INDEX_PATH = path.join(CACHE_ROOT, 'index.json');
const DIFF_DIR = path.resolve(process.cwd(), 'diff');
const INPUTS_DIR = path.resolve(process.cwd(), 'cli/inputs');

const MIN_COLLAPSE_GROUP = 3;
const MIN_COLLAPSE_BLOCK_CHARS = 150;
const KEEP_TOKEN_NAMES = true;

/**
 * Parse Figma URL or raw nodeId into { fileKey, nodeId, rawNodeId, cacheKey, sourceUrl }
 */
function parseFigmaInput(input, secondArg) {
	if (!input) return null;
	const trimmed = input.trim();

	let fileKey = null;
	let nodeId = null;
	let sourceUrl = null;

	// Case 1: Full Figma URL
	if (trimmed.startsWith('http://') || trimmed.startsWith('https://') || trimmed.includes('figma.com/')) {
		sourceUrl = trimmed;
		try {
			const urlObj = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
			const pathParts = urlObj.pathname.split('/').filter(Boolean);

			// Handle /design/:fileKey/branch/:branchKey/:fileName or /design/:fileKey/:fileName or /file/:fileKey/:fileName
			const designIdx = pathParts.findIndex((p) => ['design', 'file', 'make', 'board', 'slides'].includes(p));
			if (designIdx !== -1 && pathParts[designIdx + 1]) {
				if (pathParts[designIdx + 2] === 'branch' && pathParts[designIdx + 3]) {
					fileKey = pathParts[designIdx + 3];
				} else {
					fileKey = pathParts[designIdx + 1];
				}
			}

			const rawNodeParam = urlObj.searchParams.get('node-id');
			if (rawNodeParam) {
				nodeId = decodeURIComponent(rawNodeParam).replace(/-/g, ':');
			} else if (pathParts[designIdx] === 'make') {
				nodeId = '0:1';
			}
		} catch (e) {
			// Fallback regex parsing if URL constructor fails
			const keyMatch = trimmed.match(
				/figma\.com\/(?:design|file|make)\/(?:[^/]+\/branch\/)?([a-zA-Z0-9]{15,128})/
			);
			if (keyMatch) fileKey = keyMatch[1];
			const nodeMatch = trimmed.match(/[?&]node-id=([^&#\s]+)/);
			if (nodeMatch) nodeId = decodeURIComponent(nodeMatch[1]).replace(/-/g, ':');
		}
	} else if (secondArg && !secondArg.startsWith('--')) {
		// Case 2: npm run figma <fileKey> <nodeId>
		fileKey = trimmed;
		nodeId = secondArg.trim().replace(/-/g, ':');
	} else {
		// Case 3: Raw nodeId (e.g. "55266:8018" or "55266-8018") or cacheKey ("fileKey__123-456")
		if (trimmed.includes('__')) {
			const [fk, nid] = trimmed.split('__');
			fileKey = fk === 'local' ? null : fk;
			nodeId = nid.replace(/-/g, ':');
		} else {
			nodeId = trimmed.replace(/-/g, ':');
		}
	}

	if (!nodeId) return { fileKey, nodeId: null, sourceUrl };

	const safeNode = nodeId.replace(/[^a-zA-Z0-9_-]/g, '-');
	const cacheKey = `${fileKey || 'local'}__${safeNode}`;

	return {
		fileKey,
		nodeId,
		safeNode,
		cacheKey,
		sourceUrl,
	};
}

function ensureDirs() {
	if (!fs.existsSync(CACHE_ROOT)) fs.mkdirSync(CACHE_ROOT, { recursive: true });
	if (!fs.existsSync(DIFF_DIR)) fs.mkdirSync(DIFF_DIR, { recursive: true });
	if (!fs.existsSync(INPUTS_DIR)) fs.mkdirSync(INPUTS_DIR, { recursive: true });
}

function loadIndex() {
	ensureDirs();
	if (!fs.existsSync(INDEX_PATH)) return { entries: {} };
	try {
		return JSON.parse(fs.readFileSync(INDEX_PATH, 'utf-8'));
	} catch (e) {
		return { entries: {} };
	}
}

function saveIndex(indexData) {
	ensureDirs();
	fs.writeFileSync(INDEX_PATH, JSON.stringify(indexData, null, '\t'), 'utf-8');
}

/**
 * Estimate LLM tokens deterministically (~BPE granularity: 4-char word chunks + punctuation)
 */
function estimateTokens(text) {
	if (!text) return 0;
	const matches = text.match(/[A-Za-z0-9_]{1,4}|[^\sA-Za-z0-9_]/g);
	return matches ? matches.length : 0;
}

/**
 * Find existing cache entry by exact cacheKey; only fallback by nodeId when fileKey is omitted
 */
function findCacheEntry(parsed) {
	const index = loadIndex();
	if (index.entries[parsed.cacheKey]) {
		const dir = path.join(CACHE_ROOT, parsed.cacheKey);
		if (fs.existsSync(dir)) return { key: parsed.cacheKey, dir, meta: index.entries[parsed.cacheKey] };
	}
	const legacyDir = path.join(LEGACY_CACHE_ROOT, parsed.cacheKey);
	if (fs.existsSync(legacyDir)) {
		return { key: parsed.cacheKey, dir: legacyDir, meta: { nodeId: parsed.nodeId, source: 'legacy-cache' } };
	}

	// Only search by nodeId when caller did NOT specify fileKey (prevents cross-file collisions)
	if (!parsed.fileKey) {
		const matches = Object.keys(index.entries).filter((k) => {
			const item = index.entries[k];
			return item.nodeId === parsed.nodeId || k.endsWith(`__${parsed.safeNode}`);
		});
		if (matches.length === 1) {
			const matchKey = matches[0];
			const dir = path.join(CACHE_ROOT, matchKey);
			if (fs.existsSync(dir)) return { key: matchKey, dir, meta: index.entries[matchKey] };
		} else if (matches.length > 1) {
			console.warn(
				chalk.yellow(
					`⚠️ Node [${parsed.nodeId}] tồn tại ở ${matches.length} file khác nhau (${matches.join(', ')}). Hãy truyền full URL hoặc fileKey để tránh nhầm file.`
				)
			);
		}
	}

	return null;
}

/**
 * Replace every <svg ...>...</svg> with a placeholder, keeping data-name / className.
 * Handles nested <svg>, '>' inside quoted attributes and {...} expressions.
 */
function omitSvgs(code) {
	let out = '';
	let i = 0;

	while (i < code.length) {
		const start = code.indexOf('<svg', i);
		if (start === -1) {
			out += code.slice(i);
			break;
		}

		const nextCh = code[start + 4];
		if (nextCh && !/[\s>/]/.test(nextCh)) {
			out += code.slice(i, start + 4);
			i = start + 4;
			continue;
		}

		out += code.slice(i, start);

		let j = start + 4;
		let quote = null;
		let brace = 0;
		for (; j < code.length; j++) {
			const c = code[j];
			if (quote) {
				if (c === quote) quote = null;
				continue;
			}
			if (c === '"' || c === "'") {
				quote = c;
				continue;
			}
			if (c === '{') {
				brace++;
				continue;
			}
			if (c === '}') {
				brace = Math.max(0, brace - 1);
				continue;
			}
			if (c === '>' && brace === 0) break;
		}

		if (j >= code.length) {
			out += code.slice(start);
			i = code.length;
			break;
		}

		const openEnd = j;
		const attrs = code.slice(start + 4, openEnd);
		let end = -1;

		if (code[openEnd - 1] === '/') {
			end = openEnd + 1;
		} else {
			const re = /<svg[\s>/]|<\/svg>/g;
			re.lastIndex = openEnd + 1;
			let depth = 1;
			let m;
			while ((m = re.exec(code)) !== null) {
				if (m[0] === '</svg>') depth--;
				else depth++;
				if (depth === 0) {
					end = m.index + m[0].length;
					break;
				}
			}
		}

		if (end === -1) {
			out += code.slice(start, openEnd + 1);
			i = openEnd + 1;
			continue;
		}

		const dataName = attrs.match(/data-name=(?:"[^"]+"|'[^']+')/);
		const className = attrs.match(/className=(?:"[^"]+"|'[^']+')/);
		const kept = [dataName && dataName[0], className && className[0]].filter(Boolean).join(' ');
		out += `<svg${kept ? ' ' + kept : ''} /* [SVG omitted] */ />`;
		i = end;
	}

	return out;
}

/**
 * Keep data-node-id only on the root node and its direct children (by indentation).
 */
function stripChildNodeIds(code, rootId) {
	const lines = code.split('\n');
	const idRe = /\sdata-node-id=["']([^"']+)["']/;
	const info = [];

	lines.forEach((l, idx) => {
		const m = l.match(idRe);
		if (m) info.push({ idx, id: m[1], indent: l.match(/^\s*/)[0].length });
	});
	if (info.length === 0) return code;

	const root = info.find((x) => x.id === rootId) || info.reduce((a, b) => (b.indent < a.indent ? b : a));
	const deeper = info.filter((x) => x.indent > root.indent && x.idx > root.idx);
	const childIndent = deeper.length ? Math.min(...deeper.map((x) => x.indent)) : null;

	const keep = new Set(
		info
			.filter((x) => x.idx === root.idx || (childIndent !== null && x.indent === childIndent && x.idx > root.idx))
			.map((x) => x.idx)
	);

	return lines
		.map((l, idx) => (idRe.test(l) && !keep.has(idx) ? l.replace(/\sdata-node-id=["'][^"']+["']/g, '') : l))
		.join('\n');
}

/**
 * Recursively collapse sibling JSX elements with identical structure + className
 * (>= MIN_COLLAPSE_GROUP items) into 1 sample + exact per-item field diffs.
 */
function collapseRepeatedElements(jsx) {
	try {
		const parseBlock = (lines, startIdx) => {
			const firstLine = lines[startIdx];
			const m = firstLine.match(/^(\s*)<([a-zA-Z0-9_.-]+)\b/);
			if (!m) return null;

			const indent = m[1];
			const tag = m[2];
			const openRe = new RegExp(`<${tag}\\b(?![^>]*\\/>)`, 'g');
			const closeRe = new RegExp(`</${tag}>`, 'g');

			let depth = 0;
			let j = startIdx;
			for (; j < lines.length; j++) {
				const l = lines[j];
				depth += (l.match(openRe) || []).length - (l.match(closeRe) || []).length;
				if (depth <= 0) break;
			}

			if (j >= lines.length || depth !== 0) return null;

			const blockLines = lines.slice(startIdx, j + 1);
			if (blockLines.length > 1) {
				const last = blockLines[blockLines.length - 1];
				if (last.slice(0, indent.length) !== indent || !last.trim().startsWith(`</${tag}>`)) return null;
			}

			return { lines: blockLines, block: blockLines.join('\n'), endIdx: j, indent, tag };
		};

		const VARIANT_ATTRS = ['src', 'href', 'alt', 'data-name'];

		const getSignature = (block) =>
			block
				.replace(/\sdata-node-id=("[^"]*"|'[^']*')/g, '')
				.replace(new RegExp(`\\s(${VARIANT_ATTRS.join('|')})=("[^"]*"|'[^']*'|\\{[^}]*\\})`, 'g'), ' $1')
				.replace(/>([^<>]+)</g, '><')
				.replace(/\s+/g, ' ')
				.trim();

		const extractFields = (block) => {
			const fields = {};
			const attrRe = new RegExp(`\\s(${VARIANT_ATTRS.join('|')})=(?:"([^"]*)"|'([^']*)'|\\{([^}]*)\\})`, 'g');
			const counts = {};
			let m;
			while ((m = attrRe.exec(block)) !== null) {
				const name = m[1];
				counts[name] = (counts[name] || 0) + 1;
				const val = m[2] !== undefined ? `"${m[2]}"` : m[3] !== undefined ? `"${m[3]}"` : `{${m[4]}}`;
				fields[`${name}${counts[name]}`] = val;
			}
			const textRe = />([^<>]+)</g;
			let t = 0;
			while ((m = textRe.exec(block)) !== null) {
				const text = m[1].replace(/\s+/g, ' ').trim();
				if (!text) continue;
				t++;
				fields[`t${t}`] = `"${text.length > 120 ? text.slice(0, 120) + '…' : text}"`;
			}
			return fields;
		};

		const recurseBlock = (blk, fn) => {
			if (blk.lines.length <= 2) return blk.lines;
			const inner = fn(blk.lines.slice(1, -1));
			return [blk.lines[0], ...inner, blk.lines[blk.lines.length - 1]];
		};

		const collapseLines = (lines) => {
			const out = [];
			let i = 0;

			while (i < lines.length) {
				const first = parseBlock(lines, i);
				if (!first) {
					out.push(lines[i]);
					i++;
					continue;
				}

				const sig = getSignature(first.block);
				const group = [first];
				let nextIdx = first.endIdx + 1;

				while (nextIdx < lines.length) {
					const nb = parseBlock(lines, nextIdx);
					if (!nb || nb.indent !== first.indent || nb.tag !== first.tag || getSignature(nb.block) !== sig)
						break;
					group.push(nb);
					nextIdx = nb.endIdx + 1;
				}

				if (group.length >= MIN_COLLAPSE_GROUP && first.block.length >= MIN_COLLAPSE_BLOCK_CHARS) {
					out.push(...recurseBlock(first, collapseLines));

					const base = extractFields(first.block);
					const diffLines = [];
					group.forEach((g, idx) => {
						if (idx === 0) return;
						const f = extractFields(g.block);
						const diffs = [];
						const keys = new Set([...Object.keys(base), ...Object.keys(f)]);
						keys.forEach((k) => {
							if (base[k] !== f[k]) diffs.push(`${k}=${f[k] === undefined ? '∅' : f[k]}`);
						});
						if (diffs.length > 0)
							diffLines.push(`${first.indent}   #${idx + 1}: ${diffs.join(' ').replace(/\*\//g, '* /')}`);
					});

					out.push(
						`${first.indent}{/* ×${group.length} sibling <${first.tag}> with identical structure & className; sample = #1 above.` +
							(diffLines.length > 0
								? ` Fields differing from #1 (items not listed are identical to #1):`
								: ` All items identical to #1.`)
					);
					out.push(...diffLines);
					out.push(`${first.indent}*/}`);
					i = nextIdx;
				} else {
					out.push(...recurseBlock(first, collapseLines));
					i = first.endIdx + 1;
				}
			}

			return out;
		};

		return collapseLines(jsx.split('\n')).join('\n');
	} catch (e) {
		return jsx;
	}
}

/**
 * Convert raw Figma arbitrary [Npx] Tailwind classes into Suocer-Pug Tailwind tokens
 * matching tailwind.config.js (spacing 1..240px -> N/4, typography -> heading/body/text-*, else rem:).
 */
function convertFigmaPxToTailwind(code) {
	if (!code) return code;

	const FONT_TOKEN_MAP = {
		72: 'heading-72',
		48: 'heading-1',
		36: 'heading-2',
		30: 'heading-3',
		24: 'heading-4',
		20: 'heading-5',
		18: 'heading-6',
		16: 'body-2',
		14: 'body-3',
		12: 'body-5',
	};
	const CONFIG_TEXT_SIZES = new Set([28, 30, 32, 34, 36, 38, 40, 42, 44, 46, 48, 50, 52, 64, 80, 96, 128, 144, 160]);
	const RADIUS_MAP = {
		0: 'rounded-none',
		4: 'rounded',
		6: 'rounded-md',
		8: 'rounded-lg',
		12: 'rounded-xl',
		16: 'rounded-2xl',
		24: 'rounded-3xl',
	};
	const BORDER_MAP = { 0: 'border-0', 1: 'border', 2: 'border-2', 4: 'border-4', 8: 'border-8' };

	// 1. Spacing utilities (1..240px -> prop-(px/4), >240px or max-w -> rem:prop-[px])
	const spacingRegex =
		/(?<![\w:-])((?:(?:sm|md|lg|xl|2xl|hover|focus|group-hover):)*)(p|px|py|pt|pr|pb|pl|m|mx|my|mt|mr|mb|ml|gap|gap-x|gap-y|space-x|space-y|w|h|min-w|min-h|max-w|max-h|top|right|bottom|left|inset)-\[(\d+(?:\.\d+)?)px\]/g;
	let out = code.replace(spacingRegex, (full, prefix, prop, numStr) => {
		if (prefix.endsWith('rem:')) return full;
		const val = Math.round(parseFloat(numStr));
		if (val === 0) return `${prefix}${prop}-0`;
		if (prop !== 'max-w' && val >= 1 && val <= 240) {
			const step = Number((val / 4).toFixed(2));
			return `${prefix}${prop}-${step}`;
		}
		return `${prefix}rem:${prop}-[${val}px]`;
	});

	// 2. Typography text-[Npx]
	const textRegex = /(?<![\w:-])((?:(?:sm|md|lg|xl|2xl|hover|focus|group-hover):)*)text-\[(\d+(?:\.\d+)?)px\]/g;
	out = out.replace(textRegex, (full, prefix, numStr) => {
		if (prefix.endsWith('rem:')) return full;
		const val = Math.round(parseFloat(numStr));
		if (FONT_TOKEN_MAP[val]) return `${prefix}${FONT_TOKEN_MAP[val]}`;
		if (CONFIG_TEXT_SIZES.has(val)) return `${prefix}text-${val}`;
		return `${prefix}rem:text-[${val}px]`;
	});

	// 3. Border radius rounded(-dir)?-[Npx]
	const radiusRegex =
		/(?<![\w:-])((?:(?:sm|md|lg|xl|2xl|hover|focus|group-hover):)*)(rounded(?:-(?:t|r|b|l|tl|tr|br|bl))?)-\[(\d+(?:\.\d+)?)px\]/g;
	out = out.replace(radiusRegex, (full, prefix, rProp, numStr) => {
		if (prefix.endsWith('rem:')) return full;
		const val = Math.round(parseFloat(numStr));
		if (rProp === 'rounded') {
			if (val >= 999) return `${prefix}rounded-full`;
			if (RADIUS_MAP[val]) return `${prefix}${RADIUS_MAP[val]}`;
		}
		return `${prefix}rem:${rProp}-[${val}px]`;
	});

	// 4. Border width border-[Npx]
	const borderRegex = /(?<![\w:-])((?:(?:sm|md|lg|xl|2xl|hover|focus|group-hover):)*)border-\[(\d+(?:\.\d+)?)px\]/g;
	out = out.replace(borderRegex, (full, prefix, numStr) => {
		if (prefix.endsWith('rem:')) return full;
		const val = Math.round(parseFloat(numStr));
		if (BORDER_MAP[val]) return `${prefix}${BORDER_MAP[val]}`;
		return `${prefix}rem:border-[${val}px]`;
	});

	// 5. Line-height / Tracking [Npx] -> rem:
	const typExtraRegex =
		/(?<![\w:-])((?:(?:sm|md|lg|xl|2xl|hover|focus|group-hover):)*)(leading|tracking)-\[(-?\d+(?:\.\d+)?)px\]/g;
	out = out.replace(typExtraRegex, (full, prefix, prop, numStr) => {
		if (prefix.endsWith('rem:')) return full;
		return `${prefix}rem:${prop}-[${numStr}px]`;
	});

	return out;
}

/**
 * Build a token-optimized Markdown spec from raw Figma JSX & Variables
 */
function buildCompactSpec(rawJsx, variablesData, parsed, source = 'local-mcp', motionData = null, commentsData = null) {
	const lines = [];
	lines.push(`# Figma Node Cached Spec: \`${parsed.nodeId}\``);
	if (parsed.fileKey) lines.push(`- **File Key**: \`${parsed.fileKey}\``);
	if (parsed.sourceUrl) lines.push(`- **Source URL**: ${parsed.sourceUrl}`);
	lines.push(`- **Cache Key**: \`${parsed.cacheKey}\` | **Source**: \`${source}\``);
	if (source === 'rest-api') {
		lines.push(
			'> ⚠️ **Nguồn: Figma REST API (Tier 3)** — Độ chính xác bố cục thấp hơn Local MCP; hãy đối chiếu kỹ với `diff/figma-mockup.png`.'
		);
	}
	lines.push('');

	// 1. Extract Asset Constants (only real URLs / image paths)
	const assets = [];
	const assetLineRegex = /^const\s+(\w+)\s*=\s*["']([^"']+)["'];?[ \t]*$/gm;
	const isAssetValue = (val) => /^https?:\/\/|^\/|^data:image\/|\.(png|jpe?g|webp|gif|svg|avif)(\?|$)/i.test(val);

	let match;
	const matchedAssetStatements = [];
	while ((match = assetLineRegex.exec(rawJsx)) !== null) {
		if (isAssetValue(match[2])) {
			assets.push({ name: match[1], url: match[2] });
			matchedAssetStatements.push(match[0]);
		}
	}

	const sectionSlug = resolveSectionSlug(parsed, rawJsx);
	const useWebp = Boolean(parsed && parsed.toWebp);
	const usedAssetNames = new Set();
	const urlToRelPath = new Map();

	if (assets.length > 0) {
		lines.push(`## 1. Linked Assets (${assets.length})`);
		assets.forEach((a) => {
			const rawRelPath = getAssetFileName(a.url, a.name, sectionSlug, null, false);
			let relPath = urlToRelPath.get(a.url);
			if (!relPath) {
				relPath = getAssetFileName(a.url, a.name, sectionSlug, usedAssetNames, useWebp);
				if (relPath) urlToRelPath.set(a.url, relPath);
			}
			a.rawRelPath = rawRelPath;
			a.relPath = relPath;
			const localHint =
				/^https?:\/\//i.test(a.url) && relPath
					? ` -> \`src/assets/img/figma/${relPath}\` (+PugImg("figma/${relPath}"))`
					: '';
			lines.push(`- \`${a.name}\`: ${a.url}${localHint}`);
		});
		lines.push('');
	}

	// 2. Clean Code Hierarchy first (so we can filter out variables already present in code)
	let cleanedCode = rawJsx;
	for (const stmt of matchedAssetStatements) {
		cleanedCode = cleanedCode.replace(stmt, '');
	}

	cleanedCode = omitSvgs(cleanedCode);

	cleanedCode = cleanedCode
		// Anchor IMPORTANT: boilerplate strictly after component closing brace or known MCP footer phrases
		.replace(/(\n\}\s*\n+)IMPORTANT:[\s\S]*$/i, '$1')
		.replace(/\nIMPORTANT:\s*(?:Do not|Make sure|Please|Note|This|The code)[\s\S]*$/i, '');

	cleanedCode = stripChildNodeIds(cleanedCode, parsed.nodeId);
	cleanedCode = cleanedCode.replace(/\n{3,}/g, '\n\n').trim();
	cleanedCode = collapseRepeatedElements(cleanedCode);
	cleanedCode = convertFigmaPxToTailwind(cleanedCode);

	// 3. Extract & Minify Design Variables (exclude variables already referenced in cleanedCode)
	if (variablesData && Object.keys(variablesData).length > 0) {
		const normalizedCode = cleanedCode.toLowerCase();
		const remainingVars = {};
		for (const [k, v] of Object.entries(variablesData)) {
			const slug = k.toLowerCase().replace(/\s+/g, '-');
			const leaf = k.split('/').pop().toLowerCase();
			const nameInCode = normalizedCode.includes(slug) || normalizedCode.includes(leaf);

			let valueInCode = false;
			if (!KEEP_TOKEN_NAMES && typeof v === 'string' && /^(#|rgba?\()/i.test(v.trim())) {
				const val = v.trim().toLowerCase().replace(/\s+/g, '');
				valueInCode = normalizedCode.replace(/\s+/g, '').includes(val);
			}

			if (!nameInCode && !valueInCode) remainingVars[k] = v;
		}
		if (Object.keys(remainingVars).length > 0) {
			lines.push('## 2. Unused Design Variables (Minified)');
			lines.push('```json');
			lines.push(JSON.stringify(remainingVars));
			lines.push('```');
			lines.push('');
		}
	}

	lines.push('## 3. Clean Component Structure (Token-Optimized)');
	lines.push('```jsx');
	lines.push(cleanedCode);
	lines.push('```');

	if (motionData && Array.isArray(motionData.nodes) && motionData.nodes.length > 0) {
		lines.push('');
		lines.push('## 4. Motion Context');
		lines.push('```json');
		lines.push(JSON.stringify(motionData));
		lines.push('```');
	}

	if (Array.isArray(commentsData) && commentsData.length > 0) {
		lines.push('');
		lines.push('## 5. Figma Comments');
		for (const c of commentsData) {
			const author = c.user?.handle || c.author || 'Designer';
			const msg = String(c.message || '')
				.replace(/\s+/g, ' ')
				.trim();
			if (msg) lines.push(`- **${author}**: ${msg}`);
		}
	}

	const compactMarkdown = lines.join('\n');
	const rawInputForTokens =
		rawJsx + (variablesData && Object.keys(variablesData).length > 0 ? '\n' + JSON.stringify(variablesData) : '');

	return {
		compactMarkdown,
		assets,
		stats: {
			rawTokens: estimateTokens(rawInputForTokens),
			compactTokens: estimateTokens(compactMarkdown),
			rawBytes: Buffer.byteLength(rawJsx, 'utf-8'),
			compactBytes: Buffer.byteLength(compactMarkdown, 'utf-8'),
		},
	};
}

/**
 * Sync cached files to active workspace targets (diff/figma-mockup.png & cli/inputs/*)
 */
const WORKSPACE_FIGMA_IMG_DIR = path.resolve(process.cwd(), 'src', 'assets', 'img', 'figma');

function toKebabSlug(str) {
	return String(str || '')
		.replace(/([a-z0-9])([A-Z])/g, '$1-$2')
		.replace(/([A-Z]+)([A-Z][a-z])/g, '$1-$2')
		.replace(/[^a-zA-Z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '')
		.toLowerCase();
}

function resolveSectionSlug(parsed, rawJsx = '') {
	if (parsed && parsed.sectionName) {
		const explicitSlug = toKebabSlug(parsed.sectionName);
		if (explicitSlug) return explicitSlug;
	}
	const genericNames = new Set(['frame', 'group', 'component', 'section', 'container', 'default', 'rectangle', 'vector', 'root']);
	if (rawJsx) {
		const fnMatch = rawJsx.match(/export\s+default\s+function\s+([A-Za-z0-9_]+)/);
		if (fnMatch && !genericNames.has(fnMatch[1].toLowerCase())) {
			const slug = toKebabSlug(fnMatch[1]);
			if (slug) return slug;
		}
		const dataNameMatch = rawJsx.match(/data-name=["']([^"']+)["']/);
		if (dataNameMatch && !genericNames.has(dataNameMatch[1].trim().toLowerCase())) {
			const slug = toKebabSlug(dataNameMatch[1]);
			if (slug && !/^\d+$/.test(slug)) return slug;
		}
	}
	return `section-${parsed?.safeNode || 'figma'}`;
}

function getAssetFileName(assetUrl, fallbackName = 'asset', sectionSlug = '', usedNames = null, toWebp = false) {
	if (!assetUrl || !/^https?:\/\//i.test(assetUrl)) return null;
	let ext = '.png';
	let rawBase = '';
	try {
		const urlObj = new URL(assetUrl);
		const base = path.basename(urlObj.pathname);
		const extMatch = base.match(/\.(svg|png|jpe?g|webp|gif|avif)$/i);
		if (extMatch) {
			ext = extMatch[0].toLowerCase();
			rawBase = base.slice(0, -ext.length);
		}
	} catch (_) {
		// Ignore URL parse error
	}

	const isHashOrNumeric = !rawBase || /^[a-f0-9]{16,}$/i.test(rawBase) || /^[a-f0-9-]{20,}$/i.test(rawBase) || /^[\d_-]+$/.test(rawBase);
	let semanticBase = '';
	if (!isHashOrNumeric) {
		semanticBase = toKebabSlug(rawBase);
	} else {
		const cleanedVar = String(fallbackName || '').replace(/^img(?=[A-Z0-9_])/, '');
		semanticBase = toKebabSlug(cleanedVar);
	}

	if (!semanticBase || ['asset', 'img', 'image', 'vector'].includes(semanticBase) || /^\d+$/.test(semanticBase)) {
		semanticBase = ext === '.svg' ? 'icon' : 'image';
	}

	// Convert raster images (png/jpg/jpeg) to .webp when requested, but keep .svg icons untouched
	if (toWebp && /\.(png|jpe?g)$/i.test(ext)) {
		ext = '.webp';
	}

	let fileName = `${semanticBase}${ext}`;
	if (usedNames) {
		let counter = 2;
		while (usedNames.has(fileName)) {
			fileName = `${semanticBase}-${counter}${ext}`;
			counter++;
		}
		usedNames.add(fileName);
	}

	return sectionSlug ? `${sectionSlug}/${fileName}` : fileName;
}

async function downloadLinkedAssets(assets, cacheDir, options = {}) {
	if (!Array.isArray(assets) || assets.length === 0) return;
	const httpAssets = assets.filter((a) => /^https?:\/\//i.test(a.url));
	if (httpAssets.length === 0) return;

	const assetsCacheDir = path.join(cacheDir, 'assets');
	if (!fs.existsSync(assetsCacheDir)) fs.mkdirSync(assetsCacheDir, { recursive: true });
	if (!fs.existsSync(WORKSPACE_FIGMA_IMG_DIR)) fs.mkdirSync(WORKSPACE_FIGMA_IMG_DIR, { recursive: true });

	const shouldCompress = Boolean(options.compress);
	const toWebp = Boolean(options.toWebp);
	const quality = Number(options.quality) || 82;
	let okCount = 0;
	let compressedCount = 0;
	let totalBefore = 0;
	let totalAfter = 0;

	for (const asset of httpAssets) {
		const relPath = asset.relPath || getAssetFileName(asset.url, asset.name, '', null, toWebp);
		if (!relPath) continue;
		const rawExt = path.extname(asset.rawRelPath || relPath) || '.png';
		const targetCachedPath = path.join(assetsCacheDir, relPath);
		const downloadCachedPath =
			toWebp && path.extname(relPath).toLowerCase() === '.webp' && rawExt.toLowerCase() !== '.webp'
				? targetCachedPath.slice(0, -5) + rawExt
				: targetCachedPath;
		fs.mkdirSync(path.dirname(targetCachedPath), { recursive: true });
		try {
			if (!fs.existsSync(targetCachedPath) && !fs.existsSync(downloadCachedPath)) {
				await downloadFileFromUrl(asset.url, downloadCachedPath);
			}
			const workingCachedPath = fs.existsSync(targetCachedPath) ? targetCachedPath : downloadCachedPath;
			let finalCachedPath = workingCachedPath;
			if (fs.existsSync(workingCachedPath)) {
				if (shouldCompress || toWebp) {
					const cRes = await compressImageFile(workingCachedPath, { quality, toWebp });
					if (!cRes.skipped) {
						totalBefore += cRes.beforeBytes;
						totalAfter += cRes.afterBytes;
						if (cRes.changed) compressedCount++;
						if (cRes.outputPath && fs.existsSync(cRes.outputPath)) {
							finalCachedPath = cRes.outputPath;
						}
					}
				}
				const finalRelPath = path.relative(assetsCacheDir, finalCachedPath).replace(/\\/g, '/');
				const workspaceAssetPath = path.join(WORKSPACE_FIGMA_IMG_DIR, finalRelPath);
				fs.mkdirSync(path.dirname(workspaceAssetPath), { recursive: true });
				fs.copyFileSync(finalCachedPath, workspaceAssetPath);
				okCount++;
			}
		} catch (err) {
			console.warn(chalk.yellow(`⚠ Không tải được asset ${asset.name} (${asset.url}): ${err.message || err}`));
		}
	}
	if (okCount > 0) {
		console.log(
			chalk.green(`✔ Đã tải & đồng bộ ${okCount}/${httpAssets.length} Figma assets vào src/assets/img/figma/`)
		);
		if (shouldCompress && totalBefore > 0) {
			const saved = Math.max(0, totalBefore - totalAfter);
			const pct = Math.round((saved / totalBefore) * 100);
			console.log(
				chalk.cyan(
					`✔ Đã nén ${compressedCount}/${okCount} Figma assets: ${formatBytes(totalBefore)} ➔ ${formatBytes(totalAfter)} (-${pct}%)`
				)
			);
		}
	}
}

function copyDirRecursiveSync(srcDir, destDir) {
	if (!fs.existsSync(srcDir)) return;
	fs.mkdirSync(destDir, { recursive: true });
	for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
		const srcPath = path.join(srcDir, entry.name);
		const destPath = path.join(destDir, entry.name);
		if (entry.isDirectory()) {
			copyDirRecursiveSync(srcPath, destPath);
		} else if (entry.isFile()) {
			fs.copyFileSync(srcPath, destPath);
		}
	}
}

function syncCacheToWorkspace(cacheDir) {
	ensureDirs();
	const cachedMockup = path.join(cacheDir, 'mockup.png');
	const targetMockup = path.join(DIFF_DIR, 'figma-mockup.png');
	if (fs.existsSync(cachedMockup)) {
		fs.copyFileSync(cachedMockup, targetMockup);
	}

	const cachedJsx = path.join(cacheDir, 'context.jsx');
	const targetJsx = path.join(INPUTS_DIR, 'developer-code.jsx');
	if (fs.existsSync(cachedJsx)) {
		fs.copyFileSync(cachedJsx, targetJsx);
	}

	const cachedSpec = path.join(cacheDir, 'compact-spec.md');
	const targetSpec = path.join(INPUTS_DIR, 'figma-spec.md');
	if (fs.existsSync(cachedSpec)) {
		fs.copyFileSync(cachedSpec, targetSpec);
	}

	const assetsCacheDir = path.join(cacheDir, 'assets');
	if (fs.existsSync(assetsCacheDir)) {
		copyDirRecursiveSync(assetsCacheDir, WORKSPACE_FIGMA_IMG_DIR);
	}
}

function postMcp(body, headers = {}) {
	return new Promise((resolve, reject) => {
		const req = http.request(
			'http://127.0.0.1:3845/mcp',
			{
				method: 'POST',
				timeout: 15000,
				headers: {
					'Content-Type': 'application/json',
					Accept: 'application/json, text/event-stream',
					...headers,
				},
			},
			(res) => {
				let data = '';
				const resHeaders = res.headers;
				res.on('data', (chunk) => (data += chunk));
				res.on('end', () => resolve({ data, headers: resHeaders, statusCode: res.statusCode }));
			}
		);
		req.on('error', reject);
		req.on('timeout', () => {
			req.destroy();
			reject(new Error('Figma Local MCP timeout (15000ms)'));
		});
		req.write(JSON.stringify(body));
		req.end();
	});
}

function downloadFileFromUrl(fileUrl, destPath) {
	return new Promise((resolve, reject) => {
		const client = fileUrl.startsWith('https') ? https : http;
		client
			.get(fileUrl, (res) => {
				if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
					return downloadFileFromUrl(res.headers.location, destPath).then(resolve).catch(reject);
				}
				if (res.statusCode !== 200) {
					return reject(new Error(`HTTP ${res.statusCode}`));
				}
				const fileStream = fs.createWriteStream(destPath);
				res.pipe(fileStream);
				fileStream.on('finish', () => {
					fileStream.close(() => resolve(destPath));
				});
			})
			.on('error', reject);
	});
}

function parseSseJson(raw) {
	if (!raw) return {};
	if (raw.includes('data: ')) {
		raw = raw
			.split('\n')
			.filter((l) => l.startsWith('data: '))
			.map((l) => l.slice(6).trim())
			.join('');
	}
	return JSON.parse(raw);
}

/**
 * Resolve FIGMA_TOKEN from CLI flag (--token=...), process.env, or runtime .env
 */
function getFigmaToken(flags = []) {
	const tokenFlag = flags.find((f) => f.startsWith('--token='));
	if (tokenFlag) return tokenFlag.slice('--token='.length).trim();
	if (process.env.FIGMA_TOKEN) return process.env.FIGMA_TOKEN.trim();

	const envPath = path.resolve(process.cwd(), '.env');
	if (fs.existsSync(envPath)) {
		try {
			const envContent = fs.readFileSync(envPath, 'utf-8');
			const match = envContent.match(/^\s*FIGMA_TOKEN\s*=\s*["']?([^"'\r\n]+)["']?/m);
			if (match) return match[1].trim();
		} catch (e) {
			// Ignore .env read errors
		}
	}
	return null;
}

function fetchJsonHttps(reqUrl, headers = {}) {
	return new Promise((resolve, reject) => {
		const req = https.get(
			reqUrl,
			{
				timeout: 20000,
				headers: {
					Accept: 'application/json',
					...headers,
				},
			},
			(res) => {
				let data = '';
				res.on('data', (chunk) => (data += chunk));
				res.on('end', () => {
					if (res.statusCode < 200 || res.statusCode >= 300) {
						return reject(new Error(`Figma REST API HTTP ${res.statusCode}: ${data.slice(0, 200)}`));
					}
					try {
						resolve(JSON.parse(data));
					} catch (e) {
						reject(new Error(`Invalid JSON from Figma REST API: ${e.message}`));
					}
				});
			}
		);
		req.on('error', reject);
		req.on('timeout', () => {
			req.destroy();
			reject(new Error('Figma REST API timeout (20000ms)'));
		});
	});
}

function figmaColorToCss(color, opacity = 1) {
	if (!color) return null;
	const r = Math.round((color.r || 0) * 255);
	const g = Math.round((color.g || 0) * 255);
	const b = Math.round((color.b || 0) * 255);
	const a = Number(((color.a !== undefined ? color.a : 1) * opacity).toFixed(2));
	if (a >= 0.99) {
		const toHex = (n) => n.toString(16).padStart(2, '0').toUpperCase();
		return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
	}
	return `rgba(${r},${g},${b},${a})`;
}

/**
 * Transform Figma REST API Node JSON into token-optimized JSX for buildCompactSpec()
 */
function transformRestNodeToCompactJsx(node, depth = 0, parentBox = null, parentHasAutoLayout = true) {
	if (!node || node.visible === false) return '';

	const indent = '\t'.repeat(depth);
	const classes = [];
	const box = node.absoluteBoundingBox || null;
	const hasAutoLayout = Boolean(node.layoutMode && node.layoutMode !== 'NONE');

	// Absolute positioning (explicit ABSOLUTE or child of non-auto-layout frame)
	if (depth > 0 && box && parentBox && (node.layoutPositioning === 'ABSOLUTE' || !parentHasAutoLayout)) {
		const dx = Math.round((box.x || 0) - (parentBox.x || 0));
		const dy = Math.round((box.y || 0) - (parentBox.y || 0));
		classes.push('absolute', `left-[${dx}px]`, `top-[${dy}px]`);
	}

	// Layout & Flex
	if (node.layoutMode === 'HORIZONTAL') {
		classes.push('flex', 'flex-row');
	} else if (node.layoutMode === 'VERTICAL') {
		classes.push('flex', 'flex-col');
	} else if (Array.isArray(node.children) && node.children.some((c) => c.visible !== false)) {
		classes.push('relative');
	}

	if (
		hasAutoLayout &&
		Array.isArray(node.children) &&
		node.children.some((c) => c.layoutPositioning === 'ABSOLUTE')
	) {
		classes.push('relative');
	}

	const justifyMap = {
		MIN: 'justify-start',
		CENTER: 'justify-center',
		MAX: 'justify-end',
		SPACE_BETWEEN: 'justify-between',
	};
	const alignMap = {
		MIN: 'items-start',
		CENTER: 'items-center',
		MAX: 'items-end',
		BASELINE: 'items-baseline',
	};
	if (hasAutoLayout) {
		if (justifyMap[node.primaryAxisAlignItems]) classes.push(justifyMap[node.primaryAxisAlignItems]);
		if (alignMap[node.counterAxisAlignItems]) classes.push(alignMap[node.counterAxisAlignItems]);
		if (node.itemSpacing > 0) classes.push(`gap-[${Math.round(node.itemSpacing)}px]`);
	}

	// Sizing modes (FILL / HUG / FIXED / GROW)
	if (node.layoutGrow === 1) classes.push('flex-1');
	if (node.layoutSizingHorizontal === 'FILL') classes.push('w-full');
	if (node.layoutSizingVertical === 'FILL') classes.push('h-full');

	// Padding
	const pt = Math.round(node.paddingTop || 0);
	const pr = Math.round(node.paddingRight || 0);
	const pb = Math.round(node.paddingBottom || 0);
	const pl = Math.round(node.paddingLeft || 0);
	if (pt || pr || pb || pl) {
		if (pt === pb && pl === pr && pt === pl) classes.push(`p-[${pt}px]`);
		else {
			if (pt === pb && pt > 0) classes.push(`py-[${pt}px]`);
			else {
				if (pt > 0) classes.push(`pt-[${pt}px]`);
				if (pb > 0) classes.push(`pb-[${pb}px]`);
			}
			if (pl === pr && pl > 0) classes.push(`px-[${pl}px]`);
			else {
				if (pl > 0) classes.push(`pl-[${pl}px]`);
				if (pr > 0) classes.push(`pr-[${pr}px]`);
			}
		}
	}

	// Dimensions
	if (box) {
		const w = Math.round(box.width || 0);
		const h = Math.round(box.height || 0);
		if (w > 0 && node.layoutSizingHorizontal !== 'FILL') classes.push(`w-[${w}px]`);
		if (h > 0 && node.layoutSizingVertical !== 'FILL') classes.push(`h-[${h}px]`);
	}

	// Radius & Overflow
	if (node.cornerRadius && node.cornerRadius > 0) {
		classes.push(`rounded-[${Math.round(node.cornerRadius)}px]`);
	}
	if (node.clipsContent) classes.push('overflow-hidden');
	if (node.opacity !== undefined && node.opacity < 0.99) {
		classes.push(`opacity-[${Number(node.opacity.toFixed(2))}]`);
	}

	// Fills & Strokes
	const visibleFills = Array.isArray(node.fills) ? node.fills.filter((f) => f.visible !== false) : [];
	const solidFill = visibleFills.find((f) => f.type === 'SOLID' && f.color);
	const hasImageFill = visibleFills.some((f) => f.type === 'IMAGE');

	if (node.type === 'TEXT') {
		if (solidFill) {
			const txtColor = figmaColorToCss(solidFill.color, solidFill.opacity ?? 1);
			if (txtColor) classes.push(`text-[${txtColor}]`);
		}
		if (node.style) {
			if (node.style.fontFamily) classes.push(`font-['${node.style.fontFamily.replace(/\s+/g, '_')}']`);
			if (node.style.fontSize) classes.push(`text-[${Math.round(node.style.fontSize)}px]`);
			if (node.style.fontWeight) classes.push(`font-[${node.style.fontWeight}]`);
			if (node.style.lineHeightPx) classes.push(`leading-[${Math.round(node.style.lineHeightPx)}px]`);
			if (node.style.letterSpacing) classes.push(`tracking-[${Number(node.style.letterSpacing.toFixed(2))}px]`);
			if (node.style.textAlignHorizontal === 'CENTER') classes.push('text-center');
			else if (node.style.textAlignHorizontal === 'RIGHT') classes.push('text-right');
			else if (node.style.textAlignHorizontal === 'JUSTIFIED') classes.push('text-justify');
		}
	} else if (solidFill) {
		const bgColor = figmaColorToCss(solidFill.color, solidFill.opacity ?? 1);
		if (bgColor) classes.push(`bg-[${bgColor}]`);
	}

	if (Array.isArray(node.strokes) && node.strokes.length > 0 && node.strokeWeight > 0) {
		const visibleStroke = node.strokes.find((s) => s.visible !== false && s.type === 'SOLID' && s.color);
		if (visibleStroke) {
			const borderColor = figmaColorToCss(visibleStroke.color, visibleStroke.opacity ?? 1);
			classes.push(`border-[${Math.round(node.strokeWeight)}px]`);
			if (borderColor) classes.push(`border-[${borderColor}]`);
		}
	}

	// Effects (Shadows & Blur)
	if (Array.isArray(node.effects)) {
		for (const eff of node.effects) {
			if (eff.visible === false) continue;
			if (eff.type === 'DROP_SHADOW' && eff.color) {
				const ox = Math.round((eff.offset && eff.offset.x) || 0);
				const oy = Math.round((eff.offset && eff.offset.y) || 0);
				const blur = Math.round(eff.radius || 0);
				const col = figmaColorToCss(eff.color, 1);
				if (col) classes.push(`shadow-[${ox}px_${oy}px_${blur}px_${col}]`);
			} else if (eff.type === 'BACKGROUND_BLUR' && eff.radius) {
				classes.push(`backdrop-blur-[${Math.round(eff.radius)}px]`);
			}
		}
	}

	const attrParts = [];
	if (node.name) attrParts.push(`data-name="${node.name.replace(/"/g, "'")}"`);
	if (depth === 0 && node.id) attrParts.push(`data-node-id="${node.id}"`);
	if (classes.length > 0) attrParts.push(`className="${classes.join(' ')}"`);
	const attrs = attrParts.length ? ' ' + attrParts.join(' ') : '';

	if (node.type === 'TEXT') {
		const text = (node.characters || '').replace(/\s+/g, ' ').trim();
		return `${indent}<p${attrs}>${text}</p>`;
	}

	if (hasImageFill) {
		return `${indent}<img${attrs} alt="${(node.name || 'image').replace(/"/g, "'")}" />`;
	}

	if (['VECTOR', 'BOOLEAN_OPERATION', 'STAR', 'LINE', 'ELLIPSE', 'REGULAR_POLYGON'].includes(node.type)) {
		return `${indent}<svg${attrs} /* [Vector omitted] */ />`;
	}

	const children = Array.isArray(node.children)
		? node.children.map((c) => transformRestNodeToCompactJsx(c, depth + 1, box, hasAutoLayout)).filter(Boolean)
		: [];

	if (children.length === 0) {
		return `${indent}<div${attrs} />`;
	}

	return `${indent}<div${attrs}>\n${children.join('\n')}\n${indent}</div>`;
}

async function checkRemoteFigmaVersion(fileKey, token) {
	if (!fileKey || !token) return null;
	try {
		const res = await fetchJsonHttps(`https://api.figma.com/v1/files/${fileKey}/versions?page_size=1`, {
			'X-Figma-Token': token,
		});
		const latest = res.versions && res.versions[0];
		return latest ? { version: String(latest.id), lastModified: latest.created_at || null } : null;
	} catch (e) {
		return null;
	}
}

async function fetchFromRestApi(parsed, token, { isContextOnly, isScreenshotOnly }) {
	const headers = { 'X-Figma-Token': token };
	const encodedNodeId = encodeURIComponent(parsed.nodeId);
	let mockupBuffer = null;
	let rawJsx = '';
	let figmaVersion = null;
	let lastModified = null;

	if (!isContextOnly) {
		console.log(chalk.blue(`[Tier 3 • REST API] Đang tải ảnh chụp mockup cho node [${parsed.nodeId}]...`));
		const imgRes = await fetchJsonHttps(
			`https://api.figma.com/v1/images/${parsed.fileKey}?ids=${encodedNodeId}&format=png&scale=2`,
			headers
		);
		const imgUrl = imgRes.images && (imgRes.images[parsed.nodeId] || Object.values(imgRes.images)[0]);
		if (imgUrl) {
			const tmpPath = path.join(DIFF_DIR, 'figma-mockup.png');
			await downloadFileFromUrl(imgUrl, tmpPath);
			if (fs.existsSync(tmpPath)) {
				mockupBuffer = fs.readFileSync(tmpPath);
			}
		}
	}

	if (!isScreenshotOnly) {
		console.log(chalk.blue(`[Tier 3 • REST API] Đang trích xuất & nén node tree [${parsed.nodeId}]...`));
		const nodeRes = await fetchJsonHttps(
			`https://api.figma.com/v1/files/${parsed.fileKey}/nodes?ids=${encodedNodeId}`,
			headers
		);
		if (nodeRes.version) figmaVersion = String(nodeRes.version);
		if (nodeRes.lastModified) lastModified = nodeRes.lastModified;
		const nodeEntry = nodeRes.nodes && (nodeRes.nodes[parsed.nodeId] || Object.values(nodeRes.nodes)[0]);
		if (nodeEntry && nodeEntry.document) {
			rawJsx = transformRestNodeToCompactJsx(nodeEntry.document, 0);
		}
	}

	return { rawJsx, variablesData: {}, mockupBuffer, figmaVersion, lastModified };
}

/**
 * Parse direct children from Figma MCP get_metadata XML output (sorted top-to-bottom by y)
 */
function parseMetadataChildren(xmlText) {
	if (!xmlText) return [];
	const lines = xmlText.split(/\r?\n/);
	const children = [];
	let depth = 0;

	const getAttr = (str, attr) => {
		const m = str.match(new RegExp(`${attr}=["']([^"']*)["']`));
		return m ? m[1] : '';
	};

	for (const rawLine of lines) {
		const line = rawLine.trim();
		if (!line || line.startsWith('<?')) continue;

		const isClosing = /^<\//.test(line);
		const isSelfClosing = /\/>$/.test(line);
		const tagMatch = line.match(/^<([a-zA-Z0-9_-]+)/);

		if (isClosing) {
			depth = Math.max(0, depth - 1);
			continue;
		}

		if (tagMatch) {
			if (depth === 1) {
				const id = getAttr(line, 'id');
				if (id) {
					children.push({
						id,
						name: getAttr(line, 'name') || tagMatch[1],
						type: tagMatch[1].toUpperCase(),
						width: Math.round(Number(getAttr(line, 'width') || 0)),
						height: Math.round(Number(getAttr(line, 'height') || 0)),
						y: Number(getAttr(line, 'y') || 0),
					});
				}
			}
			if (!isSelfClosing) depth += 1;
		}
	}

	return children.sort((a, b) => a.y - b.y);
}

async function handleSplitPage(parsed, { isForce, isRestApiOnly, flags }) {
	ensureDirs();
	const cacheDir = path.join(CACHE_ROOT, parsed.cacheKey);
	const sectionsJsonPath = path.join(cacheDir, 'sections.json');
	const sectionsMdPath = path.join(cacheDir, 'sections.md');

	let sections = null;
	let sourceTier = 'cache';

	if (!isForce && fs.existsSync(sectionsJsonPath)) {
		try {
			sections = JSON.parse(fs.readFileSync(sectionsJsonPath, 'utf-8'));
		} catch (e) {
			sections = null;
		}
	}

	if (!sections && !isRestApiOnly) {
		try {
			console.log(
				chalk.blue(`[Split • Tier 2 Local MCP] Đang lấy cấu trúc section con của node [${parsed.nodeId}]...`)
			);
			const initRes = await postMcp({
				jsonrpc: '2.0',
				method: 'initialize',
				params: {
					protocolVersion: '2024-11-05',
					capabilities: {},
					clientInfo: { name: 'suocer-pug-figma-cache', version: '2.0.0' },
				},
				id: 1,
			});
			const sessionId = initRes.headers['mcp-session-id'];
			const sessionHeaders = sessionId ? { 'mcp-session-id': sessionId } : {};
			await postMcp({ jsonrpc: '2.0', method: 'notifications/initialized' }, sessionHeaders);

			const mcpArgs = { nodeId: parsed.nodeId };
			if (parsed.fileKey) mcpArgs.fileKey = parsed.fileKey;

			const metaRes = await postMcp(
				{
					jsonrpc: '2.0',
					method: 'tools/call',
					params: { name: 'get_metadata', arguments: mcpArgs },
					id: 2,
				},
				sessionHeaders
			);
			const parsedMeta = parseSseJson(metaRes.data);
			const xmlText =
				parsedMeta.result && parsedMeta.result.content
					? parsedMeta.result.content
							.filter((c) => c.type === 'text' && c.text)
							.map((c) => c.text)
							.join('\n')
					: '';
			if (xmlText) {
				sections = parseMetadataChildren(xmlText);
				sourceTier = 'local-mcp';
			}
		} catch (err) {
			console.warn(chalk.yellow(`[Split • Tier 2 Offline]: ${err.message || err}`));
		}
	}

	if (!sections) {
		const figmaToken = getFigmaToken(flags);
		if (figmaToken && parsed.fileKey) {
			try {
				console.log(
					chalk.blue(
						`[Split • Tier 3 REST API] Đang lấy danh sách section con (depth=2) của [${parsed.nodeId}]...`
					)
				);
				const nodeRes = await fetchJsonHttps(
					`https://api.figma.com/v1/files/${parsed.fileKey}/nodes?ids=${encodeURIComponent(parsed.nodeId)}&depth=2`,
					{ 'X-Figma-Token': figmaToken }
				);
				const entry = nodeRes.nodes && (nodeRes.nodes[parsed.nodeId] || Object.values(nodeRes.nodes)[0]);
				const rawChildren =
					entry && entry.document && Array.isArray(entry.document.children) ? entry.document.children : [];
				sections = rawChildren
					.filter((c) => c.visible !== false)
					.map((c) => ({
						id: c.id,
						name: c.name || c.type,
						type: c.type,
						width: Math.round((c.absoluteBoundingBox && c.absoluteBoundingBox.width) || 0),
						height: Math.round((c.absoluteBoundingBox && c.absoluteBoundingBox.height) || 0),
						y: (c.absoluteBoundingBox && c.absoluteBoundingBox.y) || 0,
					}))
					.sort((a, b) => a.y - b.y);
				sourceTier = 'rest-api';
			} catch (apiErr) {
				console.error(chalk.red('[Split • Tier 3 Error]:'), apiErr.message || apiErr);
			}
		}
	}

	if (!sections || sections.length === 0) {
		console.error(chalk.red(`\n✖ Không tách được section con nào từ node [${parsed.nodeId}].`));
		console.log(
			chalk.yellow('👉 Hãy mở Figma Desktop (MCP 3845) hoặc cấu hình FIGMA_TOKEN cho Tier 3 REST API.\n')
		);
		process.exit(2);
	}

	if (!fs.existsSync(cacheDir)) fs.mkdirSync(cacheDir, { recursive: true });
	fs.writeFileSync(sectionsJsonPath, JSON.stringify(sections, null, '\t'), 'utf-8');

	const mdLines = [
		`# Figma Page Sections: \`${parsed.nodeId}\` (${sections.length} sections)`,
		`- **Source**: ${sourceTier}`,
		parsed.fileKey ? `- **File Key**: \`${parsed.fileKey}\`` : '',
		'',
		'## Sequential Build Checklist (Copy into TASK_PROMPT.md if needed)',
		'',
	].filter((l) => l !== null);

	const table = new Table({
		head: [
			chalk.cyan('#'),
			chalk.cyan('Section Name'),
			chalk.cyan('Node ID'),
			chalk.cyan('Size (W×H)'),
			chalk.cyan('Extract Command'),
		],
		style: { head: [], border: ['gray'] },
	});

	sections.forEach((sec, idx) => {
		const cmd = parsed.fileKey ? `npm run figma ${parsed.fileKey} ${sec.id}` : `npm run figma ${sec.id}`;
		const sizeStr = `${sec.width}×${sec.height}`;
		table.push([idx + 1, chalk.bold(sec.name), chalk.yellow(sec.id), sizeStr, chalk.green(cmd)]);
		mdLines.push(`- [ ] **${idx + 1}. ${sec.name}** (\`${sec.id}\`, ${sizeStr}) ➔ \`${cmd}\``);
	});

	fs.writeFileSync(sectionsMdPath, mdLines.join('\n'), 'utf-8');
	const relMdPath = path.relative(process.cwd(), sectionsMdPath).replace(/\\/g, '/');

	console.log(
		`\n${chalk.bgMagenta.white.bold(` 🧩 FIGMA PAGE SPLIT (${sections.length} SECTIONS • ${sourceTier}) `)}`
	);
	console.log(table.toString());
	console.log(
		chalk.cyan(`└─ Checklist File : `) +
			chalk.underline(relMdPath) +
			chalk.gray(' (Có thể copy vào TASK_PROMPT.md)\n')
	);
}

/**
 * Save data into .agent/cache/figma/<cacheKey>/ and update index.json
 */
async function writeNodeCache(
	parsed,
	{
		rawJsx = '',
		variablesData = {},
		motionData = null,
		commentsData = null,
		mockupBuffer = null,
		mockupSourcePath = null,
		source = 'local-mcp',
		figmaVersion = null,
		lastModified = null,
	}
) {
	ensureDirs();
	const cacheDir = path.join(CACHE_ROOT, parsed.cacheKey);
	if (!fs.existsSync(cacheDir)) fs.mkdirSync(cacheDir, { recursive: true });

	if (mockupBuffer) {
		fs.writeFileSync(path.join(cacheDir, 'mockup.png'), mockupBuffer);
	} else if (mockupSourcePath && fs.existsSync(mockupSourcePath)) {
		fs.copyFileSync(mockupSourcePath, path.join(cacheDir, 'mockup.png'));
	}

	if (rawJsx) {
		fs.writeFileSync(path.join(cacheDir, 'context.jsx'), rawJsx, 'utf-8');
	}

	if (variablesData && Object.keys(variablesData).length > 0) {
		fs.writeFileSync(path.join(cacheDir, 'variables.json'), JSON.stringify(variablesData, null, '\t'), 'utf-8');
	}

	if (motionData && Array.isArray(motionData.nodes) && motionData.nodes.length > 0) {
		fs.writeFileSync(path.join(cacheDir, 'motion.json'), JSON.stringify(motionData, null, '\t'), 'utf-8');
	}

	if (Array.isArray(commentsData) && commentsData.length > 0) {
		fs.writeFileSync(path.join(cacheDir, 'comments.json'), JSON.stringify(commentsData, null, '\t'), 'utf-8');
	}

	const { compactMarkdown, assets, stats } = buildCompactSpec(
		rawJsx || '',
		variablesData,
		parsed,
		source,
		motionData,
		commentsData
	);
	fs.writeFileSync(path.join(cacheDir, 'compact-spec.md'), compactMarkdown, 'utf-8');

	const index = loadIndex();
	const prev = index.entries[parsed.cacheKey] || {};
	const savedRatio =
		stats.rawTokens > stats.compactTokens
			? `${Math.round((1 - stats.compactTokens / stats.rawTokens) * 100)}%`
			: '0%';

	const meta = {
		cacheKey: parsed.cacheKey,
		fileKey: parsed.fileKey || prev.fileKey || 'local',
		nodeId: parsed.nodeId,
		sourceUrl: parsed.sourceUrl || prev.sourceUrl || null,
		source,
		figmaVersion: figmaVersion || prev.figmaVersion || null,
		lastModified: lastModified || prev.lastModified || null,
		cachedAt: new Date().toISOString(),
		hits: (prev.hits || 0) + 1,
		rawTokens: stats.rawTokens,
		compactTokens: stats.compactTokens,
		rawKB: Number((stats.rawBytes / 1024).toFixed(1)),
		compactKB: Number((stats.compactBytes / 1024).toFixed(1)),
		savedRatio,
		hasMockup: fs.existsSync(path.join(cacheDir, 'mockup.png')),
		assetsCount: assets.length,
	};

	fs.writeFileSync(path.join(cacheDir, 'meta.json'), JSON.stringify(meta, null, '\t'), 'utf-8');
	index.entries[parsed.cacheKey] = meta;
	saveIndex(index);

	await downloadLinkedAssets(assets, cacheDir, {
		compress: Boolean(parsed.compress),
		toWebp: Boolean(parsed.toWebp),
		quality: parsed.compressQuality,
	});
	syncCacheToWorkspace(cacheDir);
	return { cacheDir, meta };
}

function printCacheReport(cacheDir, meta, isHit) {
	const relCacheDir = path.relative(process.cwd(), cacheDir).replace(/\\/g, '/');
	const statusBadge = isHit
		? chalk.bgGreen.black.bold(' ⚡ TIER 1: FIGMA CACHE HIT (0 TOKENS USED) ')
		: chalk.bgCyan.black.bold(` 💾 FIGMA CACHED & OPTIMIZED (${meta.source || 'local-mcp'}) `);

	const rawTok = meta.rawTokens || meta.rawKB + 'KB';
	const cmpTok = meta.compactTokens || meta.compactKB + 'KB';

	console.log(`\n${statusBadge}`);
	console.log(chalk.cyan(`├─ Cache Key      : `) + chalk.bold(meta.cacheKey));
	console.log(
		chalk.cyan(`├─ Node ID        : `) +
			chalk.yellow(meta.nodeId) +
			(meta.fileKey ? ` (File: ${meta.fileKey})` : '') +
			(meta.figmaVersion ? chalk.gray(` [v:${meta.figmaVersion}]`) : '')
	);
	if (meta.source) {
		console.log(chalk.cyan(`├─ Source Tier    : `) + chalk.magenta(meta.source));
	}
	console.log(
		chalk.cyan(`├─ Token Reduction: `) +
			chalk.green(`${rawTok} ➔ ${cmpTok} tokens [Tiết kiệm ${meta.savedRatio}]`) +
			chalk.gray(` (${meta.rawKB}KB ➔ ${meta.compactKB}KB)`)
	);
	console.log(
		chalk.cyan(`├─ Compact Spec   : `) +
			chalk.underline(`${relCacheDir}/compact-spec.md`) +
			chalk.gray(' (AI đọc file này!)')
	);
	console.log(
		chalk.cyan(`├─ Full JSX Code  : `) +
			`${relCacheDir}/context.jsx` +
			chalk.gray(' (Synced -> cli/inputs/developer-code.jsx)')
	);
	if (meta.hasMockup) {
		console.log(
			chalk.cyan(`└─ Mockup Image   : `) +
				`${relCacheDir}/mockup.png` +
				chalk.gray(' (Synced -> diff/figma-mockup.png)\n')
		);
	} else {
		console.log(chalk.cyan(`└─ Mockup Image   : `) + chalk.yellow('Chưa có mockup.png\n'));
	}
}

function handleListCache() {
	const index = loadIndex();
	const keys = Object.keys(index.entries);
	if (keys.length === 0) {
		console.log(chalk.yellow('\n[Figma Cache] Chưa có dữ liệu cache nào trong .agent/cache/figma/\n'));
		return;
	}

	const table = new Table({
		head: [
			chalk.cyan.bold('Cache Key'),
			chalk.cyan.bold('Node ID'),
			chalk.cyan.bold('Tokens (Raw ➔ Compact)'),
			chalk.cyan.bold('Mockup'),
			chalk.cyan.bold('Hits'),
			chalk.cyan.bold('Cached At'),
		],
		style: { head: [], border: ['gray'] },
	});

	keys.forEach((k) => {
		const m = index.entries[k];
		const tokStr =
			m.rawTokens && m.compactTokens
				? `${m.rawTokens} ➔ ${chalk.green(m.compactTokens)} (-${m.savedRatio})`
				: `${m.rawKB}KB ➔ ${chalk.green(m.compactKB + 'KB')} (-${m.savedRatio})`;
		table.push([
			chalk.bold(m.cacheKey),
			chalk.yellow(m.nodeId),
			tokStr,
			m.hasMockup ? chalk.green('✔ Yes') : chalk.red('✖ No'),
			m.hits || 1,
			m.cachedAt ? m.cachedAt.slice(0, 19).replace('T', ' ') : '-',
		]);
	});

	console.log(`\n${chalk.cyan.bold('▶ Figma Local Cache Registry')} ${chalk.gray(`(${keys.length} nodes cached)`)}`);
	console.log(table.toString() + '\n');
}

function handleClearCache(targetArg) {
	ensureDirs();
	if (targetArg && targetArg !== '--clear') {
		const parsed = parseFigmaInput(targetArg);
		const found = parsed ? findCacheEntry(parsed) : null;
		if (found) {
			fs.rmSync(found.dir, { recursive: true, force: true });
			const index = loadIndex();
			delete index.entries[found.key];
			saveIndex(index);
			console.log(chalk.green(`\n✔ Đã xóa cache của node [${found.key}].\n`));
			return;
		}
	}
	fs.rmSync(CACHE_ROOT, { recursive: true, force: true });
	ensureDirs();
	console.log(chalk.green('\n✔ Đã xóa toàn bộ Figma cache trong .agent/cache/figma/\n'));
}

async function main() {
	const args = process.argv.slice(2);
	const flags = args.filter((arg) => arg.startsWith('--'));
	const positional = args.filter((arg) => !arg.startsWith('--'));

	if (flags.includes('--list') || positional[0] === 'list') {
		return handleListCache();
	}

	if (flags.includes('--clear') || positional[0] === 'clear') {
		return handleClearCache(positional[1] || positional[0]);
	}

	const inputTarget = positional[0];
	const secondTarget = positional[1];

	if (!inputTarget) {
		console.log(chalk.bold.yellow('\n[Figma Smart Cache & Extract Tool]'));
		console.log(chalk.cyan('Usage:'));
		console.log('  npm run figma "<Figma-URL-or-NodeID>" [--force] [--check] [--save] [--api] [--split] [--compress]');
		console.log('  npm run figma:compress "<Figma-URL>" # Lấy ảnh Figma đồng thời nén ảnh luôn');
		console.log('  npm run figma:split "<Figma-Page-URL>" # Tách 1 Page thành danh sách Section con');
		console.log('  npm run figma:list                  # Xem danh sách các node đã cache');
		console.log('  npm run figma:clear [nodeId]        # Xóa cache');
		console.log(chalk.cyan('\nExamples:'));
		console.log('  npm run figma "https://www.figma.com/design/abc123XYZ/Project?node-id=55266-8018"');
		console.log('  npm run figma 55266:8018');
		console.log('  npm run figma:save "https://www.figma.com/design/abc123XYZ/Project?node-id=55266-8018"\n');
		return;
	}

	const parsed = parseFigmaInput(inputTarget, secondTarget);
	if (!parsed || !parsed.nodeId) {
		console.error(chalk.red('\n✖ Không tìm thấy node-id hợp lệ trong URL hoặc tham số đầu vào!'));
		console.error(
			chalk.yellow(
				'👉 Hãy truyền link Figma có chứa ?node-id=... hoặc truyền trực tiếp mã nodeId (vd: 123:456).\n'
			)
		);
		process.exit(1);
	}

	const sectionFlag = flags.find((f) => f.startsWith('--section='));
	if (sectionFlag) {
		parsed.sectionName = sectionFlag.split('=').slice(1).join('=').trim();
	}

	const isForce = flags.includes('--force') || flags.includes('--refresh');
	const isCheckOnly = flags.includes('--check');
	const isSaveManual = flags.includes('--save') || positional[0] === 'save';
	const isScreenshotOnly = flags.includes('--screenshot-only');
	const isContextOnly = flags.includes('--context-only');
	const isRestApiOnly = flags.includes('--api') || flags.includes('--rest');
	const isSplit = flags.includes('--split') || flags.includes('--sections') || positional[0] === 'split';
	const isCompress = flags.includes('--compress') || flags.includes('--optimize') || flags.includes('--webp');
	const noWebp = flags.includes('--no-webp');
	const qualityFlag = flags.find((f) => f.startsWith('--quality='));
	parsed.compress = isCompress;
	parsed.toWebp = isCompress && !noWebp;
	parsed.compressQuality = qualityFlag ? Number(qualityFlag.split('=')[1]) || 82 : 82;

	if (isSplit) {
		const targetForSplit = positional[0] === 'split' ? parseFigmaInput(positional[1], positional[2]) : parsed;
		await handleSplitPage(targetForSplit, { isForce, isRestApiOnly, flags });
		return;
	}

	// Mode: Manual Save from cli/inputs/developer-code.jsx & diff/figma-mockup.png (when fetched via Cloud/Plugin MCP)
	if (isSaveManual) {
		const targetForSave = positional[0] === 'save' ? parseFigmaInput(positional[1], positional[2]) : parsed;
		if (targetForSave && parsed.sectionName) targetForSave.sectionName = parsed.sectionName;
		if (!targetForSave || !targetForSave.nodeId) {
			console.error(chalk.red('✖ Thiếu URL hoặc nodeId để lưu cache!'));
			process.exit(1);
		}
		const jsxPath = path.join(INPUTS_DIR, 'developer-code.jsx');
		const varsPath = path.join(INPUTS_DIR, 'developer-variables.json');
		const mockPath = path.join(DIFF_DIR, 'figma-mockup.png');

		const rawJsx = fs.existsSync(jsxPath) ? fs.readFileSync(jsxPath, 'utf-8') : '';
		let variablesData = {};
		if (fs.existsSync(varsPath)) {
			try {
				variablesData = JSON.parse(fs.readFileSync(varsPath, 'utf-8'));
			} catch (e) {
				variablesData = {};
			}
		}

		if (!rawJsx && !fs.existsSync(mockPath)) {
			console.error(
				chalk.red('✖ Không tìm thấy cli/inputs/developer-code.jsx hoặc diff/figma-mockup.png để lưu vào cache!')
			);
			process.exit(1);
		}

		const { cacheDir, meta } = await writeNodeCache(targetForSave, {
			rawJsx,
			variablesData,
			mockupSourcePath: fs.existsSync(mockPath) ? mockPath : null,
			source: 'manual-save',
		});
		printCacheReport(cacheDir, meta, false);
		return;
	}

	// Step 1: Check Local Disk Cache First
	const existing = findCacheEntry(parsed);
	if (existing && !isForce) {
		const hasSpec = fs.existsSync(path.join(existing.dir, 'compact-spec.md'));
		const hasMockup = fs.existsSync(path.join(existing.dir, 'mockup.png'));

		if ((isScreenshotOnly && hasMockup) || (isContextOnly && hasSpec) || (hasSpec && hasMockup) || hasSpec) {
			const index = loadIndex();
			if (index.entries[existing.key]) {
				index.entries[existing.key].hits = (index.entries[existing.key].hits || 1) + 1;
				saveIndex(index);
				existing.meta = index.entries[existing.key];
			}
			syncCacheToWorkspace(existing.dir);
			if (parsed.compress) {
				const assetsCacheDir = path.join(existing.dir, 'assets');
				if (fs.existsSync(assetsCacheDir)) {
					const cSummary = await compressDirectory(assetsCacheDir, { quality: parsed.compressQuality });
					syncCacheToWorkspace(existing.dir);
					if (cSummary.totalFiles > 0) {
						const pct =
							cSummary.totalBefore > 0
								? Math.round((cSummary.savedBytes / cSummary.totalBefore) * 100)
								: 0;
						console.log(
							chalk.cyan(
								`✔ Đã nén ${cSummary.compressedFiles}/${cSummary.totalFiles} Figma assets: ${formatBytes(cSummary.totalBefore)} ➔ ${formatBytes(cSummary.totalAfter)} (-${pct}%)`
							)
						);
					}
				}
			}
			printCacheReport(existing.dir, existing.meta, true);
			return;
		}
	}

	if (isCheckOnly) {
		console.log(
			chalk.yellow(`\n[Figma Cache Miss] Node ${parsed.nodeId} (${parsed.cacheKey}) chưa có trong cache.\n`)
		);
		process.exit(1);
	}

	// Tier 2: Cache Miss -> Fetch from Local Figma Desktop MCP (port 3845) unless --api is forced
	let tier2Error = null;
	if (!isRestApiOnly) {
		try {
			console.log(
				chalk.blue(
					`[Tier 2 • Local MCP] Cache Miss (${parsed.cacheKey}) ➔ Đang kết nối Figma MCP (127.0.0.1:3845)...`
				)
			);
			const initRes = await postMcp({
				jsonrpc: '2.0',
				method: 'initialize',
				params: {
					protocolVersion: '2024-11-05',
					capabilities: {},
					clientInfo: { name: 'suocer-pug-figma-cache', version: '2.0.0' },
				},
				id: 1,
			});

			const sessionId = initRes.headers['mcp-session-id'];
			const sessionHeaders = sessionId ? { 'mcp-session-id': sessionId } : {};

			await postMcp(
				{
					jsonrpc: '2.0',
					method: 'notifications/initialized',
				},
				sessionHeaders
			);

			const mcpArgs = { nodeId: parsed.nodeId };
			if (parsed.fileKey) mcpArgs.fileKey = parsed.fileKey;

			let mockupBuffer = null;
			let rawJsx = '';
			let variablesData = {};
			let motionData = null;
			let commentsData = null;

			// 1. Capture Mockup Screenshot
			if (!isContextOnly) {
				console.log(chalk.blue(`[2/3] Đang tải ảnh chụp mockup cho node [${parsed.nodeId}]...`));
				const screenshotRes = await postMcp(
					{
						jsonrpc: '2.0',
						method: 'tools/call',
						params: {
							name: 'get_screenshot',
							arguments: mcpArgs,
						},
						id: 2,
					},
					sessionHeaders
				);

				const parsedScreenshot = parseSseJson(screenshotRes.data);
				if (parsedScreenshot.result && parsedScreenshot.result.content) {
					for (const item of parsedScreenshot.result.content) {
						if (item.type === 'image' && item.data) {
							mockupBuffer = Buffer.from(item.data, 'base64');
							break;
						} else if (item.type === 'text' && item.text) {
							const urlMatch = item.text.match(/https?:\/\/[^\s"'<>]+/);
							if (urlMatch) {
								const tmpPath = path.join(DIFF_DIR, 'figma-mockup.png');
								await downloadFileFromUrl(urlMatch[0], tmpPath);
								if (fs.existsSync(tmpPath)) {
									mockupBuffer = fs.readFileSync(tmpPath);
								}
							}
						}
					}
				}
			}

			// 2. Fetch Design Context & Variables
			if (!isScreenshotOnly) {
				console.log(
					chalk.blue(`[3/3] Đang trích xuất Design Context & Variables cho node [${parsed.nodeId}]...`)
				);
				const contextRes = await postMcp(
					{
						jsonrpc: '2.0',
						method: 'tools/call',
						params: {
							name: 'get_design_context',
							arguments: { ...mcpArgs, excludeScreenshot: true },
						},
						id: 3,
					},
					sessionHeaders
				);

				const parsedContext = parseSseJson(contextRes.data);
				if (parsedContext.result && parsedContext.result.content) {
					const textItem = parsedContext.result.content.find((c) => c.type === 'text');
					if (textItem && textItem.text) {
						rawJsx = textItem.text;
					}
				}

				try {
					const varRes = await postMcp(
						{
							jsonrpc: '2.0',
							method: 'tools/call',
							params: {
								name: 'get_variable_defs',
								arguments: mcpArgs,
							},
							id: 4,
						},
						sessionHeaders
					);
					const parsedVars = parseSseJson(varRes.data);
					if (parsedVars.result && parsedVars.result.content) {
						const varText = parsedVars.result.content.find((c) => c.type === 'text');
						if (varText && varText.text) {
							try {
								variablesData = JSON.parse(varText.text);
							} catch (e) {
								variablesData = { raw: varText.text };
							}
						}
					}
				} catch (e) {
					// Ignore variable_defs error
				}

				try {
					const motionRes = await postMcp(
						{
							jsonrpc: '2.0',
							method: 'tools/call',
							params: {
								name: 'get_motion_context',
								arguments: { ...mcpArgs, recursive: true },
							},
							id: 5,
						},
						sessionHeaders
					);
					const parsedMotion = parseSseJson(motionRes.data);
					if (parsedMotion.result && parsedMotion.result.content) {
						const motionText = parsedMotion.result.content.find((c) => c.type === 'text');
						if (motionText && motionText.text) {
							const parsedJson = JSON.parse(motionText.text);
							if (parsedJson && Array.isArray(parsedJson.nodes) && parsedJson.nodes.length > 0) {
								motionData = parsedJson;
							}
						}
					}
				} catch (e) {
					// Ignore get_motion_context if unsupported or empty
				}

				try {
					const commentRes = await postMcp(
						{
							jsonrpc: '2.0',
							method: 'tools/call',
							params: {
								name: 'get_comments',
								arguments: { fileKey: parsed.fileKey, nodeId: parsed.nodeId },
							},
							id: 6,
						},
						sessionHeaders
					);
					const parsedComments = parseSseJson(commentRes.data);
					if (parsedComments.result && parsedComments.result.content) {
						const cText = parsedComments.result.content.find((c) => c.type === 'text');
						if (cText && cText.text) {
							const parsedJson = JSON.parse(cText.text);
							const list = Array.isArray(parsedJson) ? parsedJson : parsedJson.comments;
							if (Array.isArray(list) && list.length > 0) {
								commentsData = list.filter((c) => !c.resolved_at);
							}
						}
					}
				} catch (e) {
					// Fallback to Figma REST API for comments if FIGMA_TOKEN is available
				}

				if ((!commentsData || commentsData.length === 0) && parsed.fileKey) {
					const figmaToken = getFigmaToken(flags);
					if (figmaToken) {
						try {
							const apiComments = await fetchJsonHttps(
								`https://api.figma.com/v1/files/${parsed.fileKey}/comments`,
								{ 'X-Figma-Token': figmaToken }
							);
							if (apiComments && Array.isArray(apiComments.comments)) {
								commentsData = apiComments.comments.filter(
									(c) => !c.resolved_at && c.client_meta && c.client_meta.node_id === parsed.nodeId
								);
							}
						} catch (e) {
							// Ignore REST comments error
						}
					}
				}
			}

			if (!rawJsx && !mockupBuffer) {
				throw new Error('Figma MCP trả về dữ liệu rỗng cho nodeId ' + parsed.nodeId);
			}

			const { cacheDir, meta } = await writeNodeCache(parsed, {
				rawJsx,
				variablesData,
				motionData,
				commentsData,
				mockupBuffer,
				source: 'local-mcp',
			});

			printCacheReport(cacheDir, meta, false);
			return;
		} catch (err) {
			tier2Error = err;
			console.warn(chalk.yellow(`\n[Tier 2 • Local MCP Offline]: ${err.message || err}`));
		}
	}

	// Tier 3: Fallback to Figma REST API (api.figma.com/v1)
	const figmaToken = getFigmaToken(flags);
	if (figmaToken && parsed.fileKey) {
		try {
			console.log(chalk.blue(`[Tier 3 • REST API] Chuyển sang Figma REST API cho file [${parsed.fileKey}]...`));
			const restData = await fetchFromRestApi(parsed, figmaToken, { isContextOnly, isScreenshotOnly });
			if (!restData.rawJsx && !restData.mockupBuffer) {
				throw new Error('Figma REST API trả về dữ liệu rỗng cho nodeId ' + parsed.nodeId);
			}
			const { cacheDir, meta } = await writeNodeCache(parsed, {
				...restData,
				source: 'rest-api',
			});
			printCacheReport(cacheDir, meta, false);
			return;
		} catch (apiErr) {
			console.error(chalk.red('\n[Tier 3 • REST API Error]:'), apiErr.message || apiErr);
		}
	} else {
		const reason = !figmaToken
			? 'Chưa cấu hình FIGMA_TOKEN (trong env, .env hoặc --token=...)'
			: 'Thiếu fileKey (hãy truyền full URL Figma thay vì chỉ nodeId)';
		console.log(chalk.yellow(`[Tier 3 • REST API Bỏ qua]: ${reason}`));
	}

	console.log(
		chalk.yellow(
			`\n💡 Gợi ý khắc phục / Fallback:\n` +
				`   1. Mở Figma Desktop + bật Dev Mode MCP Server (cổng 3845) cho Tier 2.\n` +
				`   2. Hoặc thêm FIGMA_TOKEN vào biến môi trường / .env để tự động dùng Tier 3 (REST API).\n` +
				`   3. Hoặc gọi Cloud MCP (figma_figma) 1 lần (excludeScreenshot: true), ghi vào cli/inputs/developer-code.jsx & diff/figma-mockup.png,\n` +
				`      rồi chạy: npm run figma:save "${parsed.sourceUrl || parsed.cacheKey}"\n`
		)
	);
	if (tier2Error && !isRestApiOnly) {
		process.exit(2);
	}
	process.exit(2);
}

main();
