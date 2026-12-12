// CG Motion - MCP bridge for clients that start a program and talk over stdin/stdout (Claude Desktop).
// Started with CG Motion's own executable in Node mode (ELECTRON_RUN_AS_NODE=1), see Help > AI assistant (MCP):
//   "CG Motion.exe" <this file> <path to mcp.json>
// It answers the handshake and the tool list itself (so the client works even when CG Motion is opened later)
// and passes every tool call on to the running app at http://127.0.0.1:<port>/mcp with the key from mcp.json.
'use strict';
const fs = require('fs');
const http = require('http');
const path = require('path');
const os = require('os');
const TOOLS = require('./mcp-tools.js');

function defaultFile() {
  const home = os.homedir();
  const base = process.platform === 'win32' ? (process.env.APPDATA || path.join(home, 'AppData', 'Roaming'))
    : process.platform === 'darwin' ? path.join(home, 'Library', 'Application Support') : (process.env.XDG_CONFIG_HOME || path.join(home, '.config'));
  return path.join(base, 'cg-motion', 'mcp.json');
}
const FILE = process.argv[2] || defaultFile();
const VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'];
const NOT_RUNNING = 'CG Motion is not open, or its AI assistant connection is off. Open CG Motion and switch it on under Help > AI assistant (MCP), then try again.';

let pending = 0, ended = false;
function out(o) { process.stdout.write(JSON.stringify(o) + '\n'); }
function settings() { return JSON.parse(fs.readFileSync(FILE, 'utf8')); }

function toolError(id, text) { out({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text }], isError: true } }); }

function forward(m, line) {
  let s;
  try { s = settings(); } catch (e) { return toolError(m.id, NOT_RUNNING); }
  if (!s.on) return toolError(m.id, NOT_RUNNING);
  pending++;
  const req = http.request({ host: '127.0.0.1', port: s.port, path: '/mcp', method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', Authorization: 'Bearer ' + s.token, 'Content-Length': Buffer.byteLength(line) } }, (res) => {
    let b = '';
    res.setEncoding('utf8');
    res.on('data', (c) => { b += c; });
    res.on('end', () => {
      if (res.statusCode === 200 && b.trim()) process.stdout.write(b.trim() + '\n');
      else if (res.statusCode !== 202) toolError(m.id, 'CG Motion answered ' + res.statusCode + ': ' + b.slice(0, 300));
      finish();
    });
  });
  req.on('error', () => { toolError(m.id, NOT_RUNNING); finish(); });
  req.setTimeout(150000, () => req.destroy(new Error('timeout')));
  req.end(line);
}
function finish() { pending--; if (ended && pending <= 0) process.exit(0); }

function handle(line) {
  let m;
  try { m = JSON.parse(line); } catch (e) { return out({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }); }
  const note = m.id === undefined || m.id === null, p = m.params || {};
  switch (m.method) {
    case 'initialize':
      return out({ jsonrpc: '2.0', id: m.id, result: { protocolVersion: VERSIONS.includes(p.protocolVersion) ? p.protocolVersion : VERSIONS[0], capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'cg-motion', title: 'CG Motion', version: '1' }, instructions: TOOLS.INSTRUCTIONS } });
    case 'ping': return out({ jsonrpc: '2.0', id: m.id, result: {} });
    case 'tools/list': return out({ jsonrpc: '2.0', id: m.id, result: { tools: TOOLS.TOOLS } });
    case 'tools/call':
      if (p.name === 'describe_format') return out({ jsonrpc: '2.0', id: m.id, result: { content: [{ type: 'text', text: TOOLS.FORMAT }] } });
      return forward(m, line);
    default:
      if (note) return;
      return out({ jsonrpc: '2.0', id: m.id, error: { code: -32601, message: 'Method not found: ' + m.method } });
  }
}

let buf = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (d) => {
  buf += d;
  let i;
  while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (line) handle(line); }
});
process.stdin.on('end', () => { ended = true; if (pending <= 0) process.exit(0); });
