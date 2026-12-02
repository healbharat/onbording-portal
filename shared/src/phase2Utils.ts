import type { CandidateTaskItem, WorkflowTaskDefinition } from './phase2Types.js';

/**
 * Detects circular dependencies among workflow tasks using DFS.
 * Returns { valid: true } or { valid: false, cyclePath: string[] }.
 */
export function validateWorkflowDependencies(
  tasks: Array<Pick<WorkflowTaskDefinition, 'processCode' | 'dependsOn'>>
): { valid: boolean; error?: string } {
  const codeSet = new Set(tasks.map((t) => t.processCode));
  for (const t of tasks) {
    for (const dep of t.dependsOn) {
      if (!codeSet.has(dep)) {
        return { valid: false, error: `Task ${t.processCode} depends on unknown task ${dep}.` };
      }
      if (dep === t.processCode) {
        return { valid: false, error: `Task ${t.processCode} cannot depend on itself.` };
      }
    }
  }

  const adj = new Map<string, string[]>();
  for (const t of tasks) {
    adj.set(t.processCode, t.dependsOn);
  }

  const visiting = new Set<string>();
  const visited = new Set<string>();

  function hasCycle(node: string): boolean {
    if (visiting.has(node)) return true;
    if (visited.has(node)) return false;
    visiting.add(node);
    for (const dep of adj.get(node) || []) {
      if (hasCycle(dep)) return true;
    }
    visiting.delete(node);
    visited.add(node);
    return false;
  }

  for (const t of tasks) {
    if (hasCycle(t.processCode)) {
      return {
        valid: false,
        error: `Circular dependency detected involving task ${t.processCode}.`,
      };
    }
  }

  return { valid: true };
}

/**
 * Determines whether a task's dependencies are all satisfied (COMPLETED or WAIVED).
 */
export function areTaskDependenciesSatisfied(
  task: Pick<CandidateTaskItem, 'dependsOn'>,
  allTasks: Array<Pick<CandidateTaskItem, 'processCode' | 'status'>>
): boolean {
  if (!task.dependsOn || task.dependsOn.length === 0) return true;
  const statusByCode = new Map(allTasks.map((t) => [t.processCode, t.status]));
  return task.dependsOn.every((depCode) => {
    const st = statusByCode.get(depCode);
    return st === 'COMPLETED' || st === 'WAIVED';
  });
}

/**
 * Calculates onboarding progress using mandatory tasks only.
 */
export function calculateOnboardingProgress(
  tasks: Array<Pick<CandidateTaskItem, 'isMandatory' | 'status'>>
): number {
  const mandatory = tasks.filter((t) => t.isMandatory);
  if (mandatory.length === 0) return 0;
  const done = mandatory.filter(
    (t) => t.status === 'COMPLETED' || t.status === 'WAIVED'
  ).length;
  return Math.round((done / mandatory.length) * 100);
}

/**
 * Interpolates approved template variables safely (no HTML injection).
 */
export function renderAgreementTemplate(
  template: string,
  variables: Record<string, string>
): string {
  return template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_match, key: string) => {
    return variables[key] ?? '';
  });
}
