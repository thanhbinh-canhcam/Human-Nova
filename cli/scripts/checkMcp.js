const fs = require('fs');
const path = require('path');
const http = require('http');
const https = require('https');
const { spawn } = require('child_process');
const Table = require('cli-table3');
const chalk = require('chalk');

function parseJsonWithLooseBackslashes(jsonStr) {
	try {
		return JSON.parse(jsonStr);
	} catch (e1) {
		// Strip comments that are not inside quotes
		let cleanStr = jsonStr.replace(/\\"|"(?:\\"|[^"])*"|(\/\/.*|\/\*[\s\S]*?\*\/)/g, (m, g1) => (g1 ? '' : m));
		// Replace single unescaped backslashes in path strings
		cleanStr = cleanStr.replace(/\\(?!["\\/bfnrt]|u[0-9a-fA-F]{4})/g, '\\\\');
		return JSON.parse(cleanStr);
	}
}

/**
 * Checks an individual MCP server connection.
 * @param {string} name - MCP Server Name
 * @param {object} server - Server configuration
 * @returns {Promise<{name: string, type: string, success: boolean, message: string}>}
 */
function checkServer(name, server) {
	return new Promise((resolve) => {
		const serverUrl = server.serverUrl || server.url;
		const command = server.command;
		const args = server.args || [];
		const env = { ...process.env, ...(server.env || {}) };

		if (serverUrl) {
			const httpModule = serverUrl.startsWith('https') ? https : http;
			let isResolved = false;

			const finishHttp = (success, msg) => {
				if (isResolved) return;
				isResolved = true;
				resolve({
					name,
					type: 'HTTP/SSE',
					success,
					message: msg || (success ? 'Connected' : 'Connection failed')
				});
			};

			const req = httpModule.get(serverUrl, { timeout: 3000 }, () => {
				finishHttp(true, 'Connected');
			});

			req.on('error', (err) => {
				finishHttp(false, err.message);
			});

			req.on('timeout', () => {
				req.destroy();
				finishHttp(false, 'Connection timeout (3000ms)');
			});
			return;
		}

		if (!command) {
			return resolve({
				name,
				type: 'Unknown',
				success: false,
				message: 'No command or serverUrl configured'
			});
		}

		// Stdio MCP Server
		let isResolved = false;
		let timer = null;
		let child = null;

		const finishStdio = (success, msg) => {
			if (isResolved) return;
			isResolved = true;
			if (timer) clearTimeout(timer);
			if (child) {
				try {
					child.stdin.end();
					child.kill();
				} catch (e) {
					// Ignore kill errors
				}
			}
			resolve({
				name,
				type: 'Stdio',
				success,
				message: msg || (success ? 'Ready' : 'Process failed')
			});
		};

		timer = setTimeout(() => {
			finishStdio(false, 'Connection timeout (4000ms)');
		}, 4000);

		// Format command string to avoid Node DEP0190 warning with shell: true
		const fullCmd = [command, ...args.map((a) => (a.includes(' ') ? `"${a}"` : a))].join(' ');

		try {
			child = spawn(fullCmd, {
				stdio: ['pipe', 'pipe', 'pipe'],
				shell: true,
				env
			});
		} catch (spawnErr) {
			return finishStdio(false, spawnErr.message);
		}

		child.on('error', (err) => finishStdio(false, err.message));
		child.on('exit', (code) => {
			if (code !== null && code !== 0 && !isResolved) {
				finishStdio(false, `Exited with code ${code}`);
			}
		});

		// Send JSON-RPC initialize request
		const initRequest = JSON.stringify({
			jsonrpc: '2.0',
			id: 1,
			method: 'initialize',
			params: {
				protocolVersion: '2024-11-05',
				capabilities: {},
				clientInfo: {
					name: 'mcp-checker',
					version: '1.0.0'
				}
			}
		}) + '\n';

		child.stdin.write(initRequest, (err) => {
			if (err) finishStdio(false, `Write error: ${err.message}`);
		});

		child.stdout.on('data', (data) => {
			const responseStr = data.toString('utf-8');
			if (responseStr.includes('jsonrpc') || responseStr.includes('result') || responseStr.includes('protocolVersion')) {
				finishStdio(true, 'Ready');
			}
		});
	});
}

/**
 * Checks MCP server connections and prints a clean, organized table.
 * @param {string} [customConfigPath] - Optional path to mcp_config.json file.
 */
async function checkMcpConnections(customConfigPath) {
	const possiblePaths = [
		customConfigPath,
		process.env.USERPROFILE ? path.join(process.env.USERPROFILE, '.gemini', 'config', 'mcp_config.json') : null,
		process.env.HOME ? path.join(process.env.HOME, '.gemini', 'config', 'mcp_config.json') : null,
		path.join(process.cwd(), '.agent', 'mcp_config.json'),
		path.join(process.cwd(), 'mcp_config.json')
	].filter(Boolean);

	const configPath = possiblePaths.find((p) => fs.existsSync(p));

	if (!configPath) {
		console.log(chalk.gray('[MCP] No mcp_config.json file found in expected paths.'));
		return { total: 0, passed: 0, failed: 0, results: [] };
	}

	let configContent = fs.readFileSync(configPath, 'utf-8');
	let mcpServers = {};

	try {
		const parsed = parseJsonWithLooseBackslashes(configContent);
		mcpServers = parsed.mcpServers || parsed.servers || {};
	} catch (err) {
		console.error(chalk.red(`[MCP] Invalid JSON in config file ${configPath}: ${err.message}`));
		return { total: 0, passed: 0, failed: 0, results: [] };
	}

	const serverNames = Object.keys(mcpServers);
	if (serverNames.length === 0) {
		console.log(chalk.gray('[MCP] No MCP servers defined in configuration.'));
		return { total: 0, passed: 0, failed: 0, results: [] };
	}

	// Run checks in parallel for maximum speed
	const results = await Promise.all(
		serverNames.map((name) => checkServer(name, mcpServers[name]))
	);

	const failedResults = results.filter((r) => !r.success);
	const passedResults = results.filter((r) => r.success);

	// Render results in a clean CLI table
	const table = new Table({
		head: [
			chalk.cyan.bold('MCP Server'),
			chalk.cyan.bold('Type'),
			chalk.cyan.bold('Status'),
			chalk.cyan.bold('Details')
		],
		colWidths: [22, 12, 14, 48],
		wordWrap: true,
		style: {
			head: [],
			border: ['gray']
		}
	});

	results.forEach((r) => {
		table.push([
			chalk.bold(r.name),
			chalk.gray(r.type),
			r.success ? chalk.green('✔ Ready') : chalk.red('✖ Failed'),
			r.success ? chalk.gray(r.message) : chalk.yellow(r.message)
		]);
	});

	console.log(`\n${chalk.cyan.bold('▶ MCP Servers Status')} ${chalk.gray(`(${configPath})`)}`);
	console.log(table.toString());

	if (failedResults.length > 0) {
		console.log(
			chalk.yellow(`⚠ ${failedResults.length} of ${results.length} MCP server(s) failed to connect.\n`)
		);
	} else {
		console.log(
			chalk.green(`✔ All ${results.length} MCP servers connected successfully.\n`)
		);
	}

	return {
		total: results.length,
		passed: passedResults.length,
		failed: failedResults.length,
		results
	};
}

// Allow direct CLI execution
if (require.main === module) {
	const customPath = process.argv[2];
	checkMcpConnections(customPath);
}

module.exports = {
	checkMcpConnections
};
