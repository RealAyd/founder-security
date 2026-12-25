import type { Workspace } from '../../src/shared/model.ts';
import { SAMPLE_DAY, sampleWorkspace } from '../../src/shared/sample.ts';

export const today = SAMPLE_DAY;
export const id = (prefix: string, n: number) => `${prefix}_${String(n).padStart(20, '0')}`;

export function emptyWorkspace(): Workspace {
  const ws = sampleWorkspace();
  for (const key of ['projects', 'people', 'assets', 'access', 'credentials', 'evidence', 'backups', 'contacts', 'tasks', 'offboardings', 'decisions', 'approvals', 'findings', 'requests', 'websites', 'problems'] as const) ws[key] = [];
  ws.facts = {};
  return ws;
}
export { sampleWorkspace };
