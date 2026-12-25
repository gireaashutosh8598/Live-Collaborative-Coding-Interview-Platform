const { EventEmitter } = require('events');

const {
  DockerRunner,
  buildDockerArguments
} = require('./dockerRunner');

function createFakeProcess({ stdout = '', stderr = '', exitCode = 0 }) {
  const child = new EventEmitter();
  child.stdout = new EventEmitter();
  child.stderr = new EventEmitter();
  child.stdin = { write: jest.fn(), end: jest.fn() };
  child.kill = jest.fn();
  process.nextTick(() => {
    if (stdout) child.stdout.emit('data', Buffer.from(stdout));
    if (stderr) child.stderr.emit('data', Buffer.from(stderr));
    child.emit('close', exitCode);
  });
  return child;
}

describe('Docker runner', () => {
  const config = {
    timeoutMs: 1000,
    maxOutputBytes: 65536,
    images: { javascript: 'node:test', cpp: 'gcc:test' }
  };

  test('builds a restricted Docker command', () => {
    const args = buildDockerArguments({
      image: 'node:test',
      command: ['node', '/job/main.js'],
      jobDirectory: 'C:\\temporary\\job',
      containerName: 'codetogether-test'
    });

    expect(args).toEqual(expect.arrayContaining([
      '--network', 'none',
      '--read-only',
      '--memory', '128m',
      '--cpus', '1',
      '--pids-limit', '64',
      '--cap-drop', 'ALL',
      '--security-opt', 'no-new-privileges:true',
      '--user', '10001:10001'
    ]));
  });

  test('runs a JavaScript test case through the restricted runner contract', async () => {
    const captured = [];
    const spawnProcess = jest.fn((_command, args) => {
      captured.push(args);
      return createFakeProcess({ stdout: 'hello\n' });
    });
    const runner = new DockerRunner({
      config,
      spawnProcess,
      logger: { error: jest.fn() }
    });

    const result = await runner.execute({
      language: 'javascript',
      source: 'console.log("hello")',
      testCases: [{ id: 'sample', input: '', expectedOutput: 'hello' }]
    });

    expect(result.status).toBe('completed');
    expect(result.passed).toBe(true);
    expect(result.testResults[0].status).toBe('passed');
    expect(captured[0]).toContain('none');
  });

  test('reports a C++ compilation error separately', async () => {
    const spawnProcess = jest.fn(() => createFakeProcess({
      stderr: '__CODETOGETHER_COMPILE_ERROR__\nsyntax error',
      exitCode: 0
    }));
    const runner = new DockerRunner({
      config,
      spawnProcess,
      logger: { error: jest.fn() }
    });

    const result = await runner.execute({
      language: 'cpp',
      source: 'int main() {',
      testCases: [{ id: 'compile', input: '', expectedOutput: '' }]
    });

    expect(result.status).toBe('compilation_error');
    expect(result.testResults[0].status).toBe('compilation_error');
    expect(result.testResults[0].stderr).toContain('syntax error');
  });
});
