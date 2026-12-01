import childProcess from 'node:child_process';

/** Stops the whole process tree: on Windows, killing `uv` alone would leave Docling's Python running. */
export function killTree(child: childProcess.ChildProcess): void {
  if (process.platform === 'win32' && child.pid !== undefined) {
    childProcess.spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }).on('error', () => child.kill());
  } else child.kill();
}
