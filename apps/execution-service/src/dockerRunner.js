const crypto = require('crypto');
const fs = require('fs/promises');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const LANGUAGE_CONFIG = Object.freeze({
  javascript: {
    filename: 'main.js',
    command: ['node', '/job/main.js']
  },
  cpp: {
    filename: 'main.cpp',
    command: [
      '/bin/sh',
      '-c',
      'g++ -std=c++17 -O2 -pipe /job/main.cpp -o /tmp/program 2>/tmp/compile.err; status=$?; if [ "$status" -ne 0 ]; then printf "__CODETOGETHER_COMPILE_ERROR__\\n" >&2; cat /tmp/compile.err >&2; exit 0; fi; /tmp/program'
    ]
  }
});

function buildDockerArguments({ image, command, jobDirectory, containerName }) {
  return [
    'run',
    '--rm',
    '--name', containerName,
    '--init',
    '--network', 'none',
    '--cpus', '1',
    '--memory', '128m',
    '--memory-swap', '128m',
    '--pids-limit', '64',
    '--read-only',
    '--tmpfs', '/tmp:rw,size=64m',
    '--cap-drop', 'ALL',
    '--security-opt', 'no-new-privileges:true',
    '--ulimit', 'nofile=64:64',
    '--ulimit', 'fsize=1048576:1048576',
    '--user', '10001:10001',
    '--mount', `type=bind,source=${jobDirectory},target=/job,readonly`,
    '-i',
    image,
    ...command
  ];
}

function appendOutput(current, chunk, maxBytes) {
  const next = `${current}${chunk}`;
  if (Buffer.byteLength(next, 'utf8') <= maxBytes) {
    return { value: next, exceeded: false };
  }

  return {
    value: Buffer.from(next, 'utf8').subarray(0, maxBytes).toString('utf8'),
    exceeded: true
  };
}

function normalizeOutput(value) {
  return String(value || '').replace(/\r\n/g, '\n').trim();
}

async function runProcess({ args, input, timeoutMs, maxOutputBytes, containerName, spawnProcess = spawn }) {
  const startedAt = Date.now();
  const child = spawnProcess('docker', args, { stdio: ['pipe', 'pipe', 'pipe'] });
  let stdout = '';
  let stderr = '';
  let outputLimitExceeded = false;
  let timedOut = false;
  let cleanupRequested = false;

  const cleanupContainer = () => {
    if (cleanupRequested) return;
    cleanupRequested = true;
    spawnProcess('docker', ['rm', '-f', containerName], { stdio: 'ignore' });
  };

  const timeout = setTimeout(() => {
    timedOut = true;
    child.kill('SIGKILL');
    cleanupContainer();
  }, timeoutMs);
  timeout.unref?.();

  child.stdout.on('data', (chunk) => {
    const result = appendOutput(stdout, chunk.toString(), maxOutputBytes);
    stdout = result.value;
    outputLimitExceeded ||= result.exceeded;
    if (result.exceeded) {
      child.kill('SIGKILL');
      cleanupContainer();
    }
  });
  child.stderr.on('data', (chunk) => {
    const result = appendOutput(stderr, chunk.toString(), maxOutputBytes);
    stderr = result.value;
    outputLimitExceeded ||= result.exceeded;
    if (result.exceeded) {
      child.kill('SIGKILL');
      cleanupContainer();
    }
  });

  if (input) {
    child.stdin.write(input);
  }
  child.stdin.end();

  const exitCode = await new Promise((resolve) => {
    child.on('close', resolve);
    child.on('error', () => resolve(null));
  });
  clearTimeout(timeout);

  return {
    exitCode,
    stdout,
    stderr,
    timedOut,
    outputLimitExceeded,
    durationMs: Date.now() - startedAt
  };
}

class DockerRunner {
  constructor({ config, spawnProcess = spawn, fileSystem = fs, tempDirectory = os.tmpdir(), logger = console }) {
    this.config = config;
    this.spawnProcess = spawnProcess;
    this.fileSystem = fileSystem;
    this.tempDirectory = tempDirectory;
    this.logger = logger;
  }

  async execute({ language, source, testCases }) {
    const languageConfig = LANGUAGE_CONFIG[language];
    if (!languageConfig) {
      return { status: 'rejected', error: 'Unsupported language' };
    }

    const results = [];
    let overallStatus = 'completed';
    const startedAt = Date.now();

    for (const testCase of testCases) {
      const result = await this.executeTestCase({ language, languageConfig, source, testCase });
      results.push({
        id: testCase.id,
        status: result.status,
        input: testCase.input,
        expectedOutput: testCase.expectedOutput,
        actualOutput: result.stdout,
        stderr: result.stderr,
        durationMs: result.durationMs
      });

      if (result.status !== 'passed' && overallStatus === 'completed') {
        overallStatus = result.status;
      }
      if (result.status === 'timeout' || result.status === 'output_limit') {
        break;
      }
    }

    return {
      status: overallStatus,
      passed: results.length > 0 && results.every((result) => result.status === 'passed'),
      durationMs: Date.now() - startedAt,
      testResults: results
    };
  }

  async executeTestCase({ language, languageConfig, source, testCase }) {
    const jobDirectory = await this.fileSystem.mkdtemp(path.join(this.tempDirectory, 'codetogether-job-'));
    const containerName = `codetogether-${crypto.randomBytes(8).toString('hex')}`;
    try {
      await this.fileSystem.writeFile(
        path.join(jobDirectory, languageConfig.filename),
        source,
        'utf8'
      );

      const processResult = await runProcess({
        args: buildDockerArguments({
          image: this.config.images[language],
          command: languageConfig.command,
          jobDirectory,
          containerName
        }),
        input: testCase.input,
        timeoutMs: this.config.timeoutMs,
        maxOutputBytes: this.config.maxOutputBytes,
        containerName,
        spawnProcess: this.spawnProcess
      });

      if (processResult.timedOut) return { ...processResult, status: 'timeout' };
      if (processResult.outputLimitExceeded) return { ...processResult, status: 'output_limit' };

      const compileMarker = '__CODETOGETHER_COMPILE_ERROR__';
      if (language === 'cpp' && processResult.stderr.startsWith(compileMarker)) {
        return {
          ...processResult,
          stderr: processResult.stderr.slice(compileMarker.length).trimStart(),
          status: 'compilation_error'
        };
      }
      if (processResult.exitCode !== 0) return { ...processResult, status: 'runtime_error' };

      const passed = normalizeOutput(processResult.stdout) === normalizeOutput(testCase.expectedOutput);
      return { ...processResult, status: passed ? 'passed' : 'failed' };
    } finally {
      await this.fileSystem.rm(jobDirectory, { recursive: true, force: true }).catch((error) => {
        this.logger.error(`Unable to remove execution directory: ${error.message}`);
      });
    }
  }
}

module.exports = {
  DockerRunner,
  LANGUAGE_CONFIG,
  buildDockerArguments,
  normalizeOutput,
  runProcess
};
