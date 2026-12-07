const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const MAX_DELIVERED_ROWS = 5;
const MAX_SURGICAL_ROWS = 8;

function mapAction(code) {
	if (code.includes('D')) return 'Deleted';
	if (code.includes('A') || code.includes('??')) return 'Created';
	return 'Modified';
}

function compactTableInSection(sectionText, maxRows) {
	const lines = sectionText.split(/\r?\n/);
	const tableIndices = [];
	for (let i = 0; i < lines.length; i++) {
		if (lines[i].trim().startsWith('|')) {
			tableIndices.push(i);
		}
	}
	if (tableIndices.length <= 2 + maxRows) {
		return { updatedText: sectionText, archivedRows: [] };
	}

	const dataIndices = tableIndices.slice(2);
	const overflowCount = dataIndices.length - maxRows;
	const indicesToArchive = new Set(dataIndices.slice(0, overflowCount));
	const archivedRows = [];
	const keptLines = [];

	for (let i = 0; i < lines.length; i++) {
		if (indicesToArchive.has(i)) {
			archivedRows.push(lines[i]);
		} else {
			keptLines.push(lines[i]);
		}
	}

	return {
		updatedText: keptLines.join('\n'),
		archivedRows,
	};
}

function compressHandoverIfNeeded(outDir) {
	const handoverPath = path.resolve(process.cwd(), 'HANDOVER.md');
	if (!fs.existsSync(handoverPath)) return 0;

	const raw = fs.readFileSync(handoverPath, 'utf8');
	const sections = raw.split(/(?=^##\s+\d+\.)/m);
	let totalArchived = 0;
	const archiveChunks = [];

	const updatedSections = sections.map((sec) => {
		if (/^##\s+2\.\s+Delivered/i.test(sec)) {
			const { updatedText, archivedRows } = compactTableInSection(sec, MAX_DELIVERED_ROWS);
			if (archivedRows.length > 0) {
				totalArchived += archivedRows.length;
				archiveChunks.push('### Archived Delivered Items', ...archivedRows, '');
			}
			return updatedText;
		}
		if (/^##\s+3\.\s+Surgical Locations/i.test(sec)) {
			const { updatedText, archivedRows } = compactTableInSection(sec, MAX_SURGICAL_ROWS);
			if (archivedRows.length > 0) {
				totalArchived += archivedRows.length;
				archiveChunks.push('### Archived Surgical Locations', ...archivedRows, '');
			}
			return updatedText;
		}
		return sec;
	});

	if (totalArchived > 0) {
		fs.writeFileSync(handoverPath, updatedSections.join(''), 'utf8');
		const archivePath = path.join(outDir, 'handover-archive.md');
		const header = `\n## Archived on ${new Date().toISOString()}\n\n`;
		fs.appendFileSync(archivePath, header + archiveChunks.join('\n') + '\n', 'utf8');
	}

	return totalArchived;
}

function main() {
	let raw = '';
	try {
		raw = execSync('git status --porcelain', { encoding: 'utf8' });
	} catch (err) {
		console.error('❌ Failed to run git status:', err.message);
		process.exit(1);
	}

	const rows = raw
		.split(/\r?\n/)
		.filter((line) => line.trim().length > 0)
		.map((line) => {
			const code = line.slice(0, 2).trim();
			const filePath = line.slice(3).trim().replace(/^"|"$/g, '');
			const fileName = path.basename(filePath);
			return `| \`${fileName}\` | ${mapAction(code)} | \`${filePath}\` |`;
		});

	const lines = [
		'# Handover Changes Stub',
		`Generated: ${new Date().toISOString()}`,
		'',
		'| File | Action | Path |',
		'| :--- | :--- | :--- |',
		...(rows.length ? rows : ['| _(no git changes)_ | - | - |']),
		'',
	];

	const outDir = path.resolve(process.cwd(), '.cache/verify');
	fs.mkdirSync(outDir, { recursive: true });
	const outPath = path.join(outDir, 'handover-stub.md');
	fs.writeFileSync(outPath, lines.join('\n'), 'utf8');

	const archivedCount = compressHandoverIfNeeded(outDir);
	const archiveMsg = archivedCount > 0 ? ` (archived ${archivedCount} old row(s) -> .cache/verify/handover-archive.md)` : '';
	console.log(`✅ Generated handover stub (${rows.length} entries) -> .cache/verify/handover-stub.md${archiveMsg}`);
}

main();
