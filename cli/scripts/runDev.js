const path = require('path');
const { spawn } = require('child_process');
const { checkMcpConnections } = require('./checkMcp');

let shuttingDown = false;
let esbuildProcess = null;

function stopProcesses(exitCode = 0) {
	if (shuttingDown) return;
	shuttingDown = true;

	if (esbuildProcess && !esbuildProcess.killed) {
		try {
			esbuildProcess.kill();
		} catch (e) {
			// Ignore kill errors
		}
	}

	process.exit(exitCode);
}

async function startDev() {
	try {
		await checkMcpConnections();
	} catch (err) {
		console.error(`[MCP] Check error: ${err.message}`);
	}

	esbuildProcess = spawn(
		process.execPath,
		[path.join(__dirname, '..', '..', 'esbuild.js'), '--watch', '--dev'],
		{
			stdio: 'inherit',
			shell: false
		}
	);

	esbuildProcess.on('error', (error) => {
		console.error(`[DEV] Failed to start esbuild: ${error.message}`);
		stopProcesses(1);
	});

	esbuildProcess.on('exit', (code) => {
		if (shuttingDown) return;
		stopProcesses(code || 0);
	});
}

process.on('SIGINT', () => stopProcesses(0));
process.on('SIGTERM', () => stopProcesses(0));

startDev();
