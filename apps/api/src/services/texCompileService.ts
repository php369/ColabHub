import { execFile } from 'child_process';
import { promisify } from 'util';
import fs from 'fs/promises';
import path from 'path';
import os from 'os';
import crypto from 'crypto';
import { logger } from '../utils/logger';

/**
 * LaTeX compile pipeline (P4, item 28, D13; also used by P5's report pipeline).
 * True LaTeX under the hood: templates are real .tex files with `{{fieldKey}}`
 * placeholders, mail-merged with escaped user input, then compiled by a real
 * engine (tectonic in production via Docker; pdflatex as the documented local
 * fallback when tectonic isn't on PATH). Shell-escape is never enabled and every
 * invocation goes through execFile (no shell), so there is no command-injection
 * surface — the only injection risk is LaTeX source injection, closed by
 * escapeLatex() on every user-supplied value before it reaches renderTemplate().
 */

const execFileAsync = promisify(execFile);
const COMPILE_TIMEOUT_MS = 20_000;
const MAX_TEMPLATE_LENGTH = 200_000;

export class TexCompileError extends Error {
  constructor(message: string, public readonly log?: string) {
    super(message);
    this.name = 'TexCompileError';
  }
}

/**
 * Escapes LaTeX special characters so user input can never break out of text
 * mode. Must be a single pass over the *original* characters — chaining
 * separate .replace() calls (e.g. backslash first, then braces) causes the
 * first substitution's own inserted braces to get re-escaped by the second.
 */
export function escapeLatex(input: string): string {
  const escaped = String(input ?? '').replace(/[\\{}$&#^_%~]/g, (c) => {
    switch (c) {
      case '\\': return '\\textbackslash{}';
      case '{': return '\\{';
      case '}': return '\\}';
      case '$': return '\\$';
      case '&': return '\\&';
      case '#': return '\\#';
      case '%': return '\\%';
      case '_': return '\\_';
      case '~': return '\\textasciitilde{}';
      case '^': return '\\textasciicircum{}';
      default: return c;
    }
  });
  return escaped.replace(/\n/g, ' \\\\ ');
}

/** Simple mail-merge: replaces `{{key}}` tokens. Values must already be escaped by the caller. */
export function renderTemplate(template: string, values: Record<string, string>): string {
  if (template.length > MAX_TEMPLATE_LENGTH) {
    throw new TexCompileError('Template exceeds maximum size');
  }
  return template.replace(/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g, (_match, key) => {
    return Object.prototype.hasOwnProperty.call(values, key) ? values[key] : '';
  });
}

/** Builds a read-only attendance table for auto-injection into the MoM template (item 28). */
export function buildAttendanceTableTex(attendees: Array<{ name: string; present: boolean }>): string {
  if (attendees.length === 0) return 'No attendance recorded.';
  const rows = attendees
    .map((a) => `${escapeLatex(a.name)} & ${a.present ? 'Present' : 'Absent'} \\\\ \\hline`)
    .join('\n');
  return [
    '\\begin{tabular}{|l|l|}',
    '\\hline',
    '\\textbf{Name} & \\textbf{Attendance} \\\\ \\hline',
    rows,
    '\\end{tabular}',
  ].join('\n');
}

export interface CompileResult {
  pdf: Buffer;
  engine: 'tectonic' | 'pdflatex';
}

export interface CompileFile {
  name: string;
  data: Buffer;
}

/**
 * Compiles a .tex source to PDF in an isolated temp directory. Tries `tectonic`
 * first (the production engine, installed via Dockerfile), falls back to
 * `pdflatex` (MiKTeX/TeX Live) when tectonic isn't on PATH — the documented
 * local-dev fallback. Never passes -shell-escape.
 */
export async function compileLatex(source: string, extraFiles: CompileFile[] = []): Promise<CompileResult> {
  const workDir = path.join(os.tmpdir(), `tex-compile-${crypto.randomUUID()}`);
  await fs.mkdir(workDir, { recursive: true });
  const mainFile = path.join(workDir, 'main.tex');

  try {
    await fs.writeFile(mainFile, source, 'utf8');
    for (const file of extraFiles) {
      await fs.writeFile(path.join(workDir, file.name), file.data);
    }

    const engine = await runEngine('tectonic', ['main.tex', '--outdir', '.'], workDir)
      .then(() => 'tectonic' as const)
      .catch(async (err) => {
        if (err?.code !== 'ENOENT') throw err;
        await runEngine('pdflatex', ['-interaction=nonstopmode', '-halt-on-error', '-no-shell-escape', 'main.tex'], workDir);
        return 'pdflatex' as const;
      });

    const pdf = await fs.readFile(path.join(workDir, 'main.pdf'));
    return { pdf, engine };
  } finally {
    await fs.rm(workDir, { recursive: true, force: true }).catch(() => undefined);
  }
}

async function runEngine(bin: string, args: string[], cwd: string): Promise<void> {
  try {
    await execFileAsync(bin, args, { cwd, timeout: COMPILE_TIMEOUT_MS, shell: false });
  } catch (error: any) {
    if (error?.code === 'ENOENT') throw error;
    logger.error(`LaTeX compile failed via ${bin}:`, { message: error?.message, stdout: error?.stdout, stderr: error?.stderr });
    throw new TexCompileError(
      'LaTeX compilation failed — check the template and submitted content for syntax errors.',
      String(error?.stdout ?? error?.stderr ?? error?.message ?? '').slice(-4000)
    );
  }
}
