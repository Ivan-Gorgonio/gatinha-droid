import { execFileSync } from 'node:child_process';
import { expect, it } from 'vitest';
it('extracts self-generated PDF, PPTX with ordered slides and notes, TXT; warns on scans', () => {
  expect(() => execFileSync('python', ['-X', 'utf8', 'tests/extract_test.py'], {
    encoding: 'utf8',
    timeout: 15000,
    stdio: 'pipe'
  })).not.toThrow();
}, 20000);
