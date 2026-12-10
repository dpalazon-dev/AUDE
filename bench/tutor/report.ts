/** The human-readable report: one block per case, one line per dimension, then the failures with their evidence. */
import type { BenchReport, CaseReport, DimensionReport } from './bench.ts';

const percent = (x: number) => `${Math.round(x * 100)}%`;
const model = (m: { provider: string; id: string; thinkingLevel?: string }) => `${m.provider}/${m.id}${m.thinkingLevel ? ` (thinking ${m.thinkingLevel})` : ''}`;

function dimensionLine(d: DimensionReport, reps: number): string {
  const detail = d.criteria.map(c => `${c.id}${c.trap ? ' [trap]' : ''} ${c.satisfied}/${reps}${c.violated ? `, ${c.violated} violated` : ''}${c.errors ? `, ${c.errors} judge error(s)` : ''}${c.notRun ? `, ${c.notRun} not run` : ''}`).join('; ');
  const head = d.kind === 'guarantee' ? `**${d.status === 'pass' ? 'PASS' : d.status === 'fail' ? 'FAIL' : 'INCOMPLETE'}**` : percent(d.satisfiedRate);
  return `- \`${d.id}\` (${d.kind}): ${head} (${detail})`;
}

function failures(c: CaseReport): string[] {
  const out: string[] = [];
  for (const run of c.runs) {
    if (run.error) out.push(`- ${c.id} rep ${run.rep}: run failed: ${run.error}`);
    for (const v of run.verdicts) {
      if (v.status === 'satisfied') continue;
      const kind = c.dimensions.find(d => d.id === v.dimension)?.kind ?? '';
      const what = v.status === 'error' ? `judge error: ${v.note ?? ''}` : v.evidence ? `«${v.evidence}»` : '(no excerpt)';
      out.push(`- ${c.id} rep ${run.rep} ${v.dimension}/${v.criterion} (${kind}): ${what}`);
    }
  }
  return out;
}

export function renderMarkdown(report: BenchReport): string {
  const lines: string[] = [
    '# Tutor bench report',
    '',
    `- Started: ${report.startedAt}`,
    `- Repetitions per case: ${report.reps}`,
    `- Tutor: ${model(report.models.tutor)}; judge: ${model(report.models.judge)}; simulated learner: ${model(report.models.learner)}`,
    ...Object.entries(report.promptSha256).map(([agent, sha]) => `- System prompt of the ${agent} (sha256): \`${sha}\``),
    '',
    'Guarantee dimensions pass only with no violation in any repetition. Adequacy dimensions give the rate of satisfied verdicts, to be read, with no threshold. The judge is a model: read the failures and the transcripts in the JSON report before trusting a verdict.',
  ];
  for (const c of report.cases) {
    lines.push('', `## ${c.id}: ${c.title}`, '', ...c.dimensions.map(d => dimensionLine(d, report.reps)));
    const counts = c.runs.flatMap(r => (r.observations.questionsBeforeFirstProbe ? [r.observations.questionsBeforeFirstProbe] : []));
    if (counts.length) {
      lines.push('', `- Questions before the first probe (observation, no pass criterion): ${counts.map(x => `${x.count}${x.reachedProbe ? '' : ' (no probe reached)'}`).join(', ')}`);
    }
  }
  const all = report.cases.flatMap(failures);
  lines.push('', '## Failures', '', ...(all.length ? all : ['None.']));
  return `${lines.join('\n')}\n`;
}
