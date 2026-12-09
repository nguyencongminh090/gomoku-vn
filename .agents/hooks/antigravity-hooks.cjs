'use strict';

const { execFile } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..', '..');
const env = { ...process.env, CLAUDE_PROJECT_DIR: root };

function runBashHook(scriptRelPath, payload) {
  const scriptPath = path.join(root, scriptRelPath);
  return new Promise((resolve, reject) => {
    const child = execFile('bash', [scriptPath], { cwd: root, env }, (error, stdout) => {
      if (error) reject(error);
      else resolve(stdout);
    });
    child.stdin.on('error', reject);
    child.stdin.end(JSON.stringify(payload));
  });
}

function extractContext(stdout) {
  if (!stdout || !stdout.trim()) return '';
  try {
    return JSON.parse(stdout).hookSpecificOutput?.additionalContext || '';
  } catch {
    return '';
  }
}

async function handleDesignGate(input) {
  // Only check on the initial invocation of a turn to avoid repeating on tool loops.
  if (typeof input.invocationNum === 'number' && input.invocationNum > 1) {
    return {};
  }
  const prompt = input.lastUserInput;
  if (typeof prompt !== 'string' || !prompt.trim()) return {};

  const stdout = await runBashHook('.claude/hooks/web-visual/design-gate.sh', { prompt });
  const context = extractContext(stdout);
  if (!context) return {};

  return {
    injectSteps: [
      {
        systemMessage: {
          systemMessage: context,
        },
      },
    ],
  };
}

async function handleUiLint(input) {
  if (input.error) return {};
  const args = input.toolCall?.args || {};
  const rawPath = args.Path || args.path;
  if (typeof rawPath !== 'string' || !rawPath) return {};

  const filePath = path.isAbsolute(rawPath)
    ? rawPath
    : path.resolve(input.cwd || root, rawPath);

  const stdout = await runBashHook('.claude/hooks/web-visual/ui-lint.sh', { file_path: filePath });
  const warnings = extractContext(stdout);
  if (!warnings) return {};

  return {
    overwriteResult: `File updated: ${filePath}\n\n${warnings}`,
  };
}

async function main() {
  const mode = process.argv[2];
  const raw = fs.readFileSync(0, 'utf8');
  const input = raw.trim() ? JSON.parse(raw) : {};

  let result = {};
  if (mode === 'design-gate') {
    result = await handleDesignGate(input);
  } else if (mode === 'ui-lint') {
    result = await handleUiLint(input);
  }

  process.stdout.write(JSON.stringify(result) + '\n');
}

main().catch(() => {
  // Fail open so hook issues never block tool execution.
  process.stdout.write('{}\n');
});
