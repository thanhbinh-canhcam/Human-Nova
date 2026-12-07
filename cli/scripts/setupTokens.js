const { run: convertFonts } = require('./convertFonts.js');
const { run: importColors } = require('./importFigmaColors.js');
const { run: buildContextIndexes } = require('./contextIndex.js');

async function run() {
	console.log('\n▶ Converting Fonts (cli/scripts/convertFonts.js)...');
	await convertFonts();

	console.log('\n▶ Importing / Syncing Colors (cli/scripts/importFigmaColors.js)...');
	await importColors();

	console.log('\n▶ Refreshing Context Indexes (.cache/context/*.md)...');
	buildContextIndexes(['--all']);

	console.log('\n✅ Token & Font setup complete.');
}

if (require.main === module) {
	run().catch((err) => {
		console.error('❌ Token & Font setup failed:', err);
		process.exit(1);
	});
}

module.exports = { run };
