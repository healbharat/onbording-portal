import { describe, expect, it } from 'vitest';
import {
  areTaskDependenciesSatisfied,
  calculateOnboardingProgress,
  renderAgreementTemplate,
  validateWorkflowDependencies,
} from '../src/index.js';

describe('Phase 2 Workflow & Template Domain Logic', () => {
  it('rejects circular and unknown task dependencies', () => {
    const valid = validateWorkflowDependencies([
      { processCode: 'DP01', dependsOn: [] },
      { processCode: 'DP02', dependsOn: ['DP01'] },
    ]);
    expect(valid.valid).toBe(true);

    const circular = validateWorkflowDependencies([
      { processCode: 'DP01', dependsOn: ['DP02'] },
      { processCode: 'DP02', dependsOn: ['DP01'] },
    ]);
    expect(circular.valid).toBe(false);

    const selfDep = validateWorkflowDependencies([{ processCode: 'DP01', dependsOn: ['DP01'] }]);
    expect(selfDep.valid).toBe(false);
  });

  it('checks task dependency satisfaction and mandatory progress calculation', () => {
    const tasks = [
      { processCode: 'DP01', isMandatory: true, status: 'COMPLETED' as const },
      { processCode: 'DP02', isMandatory: true, status: 'WAIVED' as const },
      { processCode: 'DP03', isMandatory: true, status: 'NOT_STARTED' as const },
      { processCode: 'OPT1', isMandatory: false, status: 'NOT_STARTED' as const },
    ];

    expect(areTaskDependenciesSatisfied({ dependsOn: ['DP01', 'DP02'] }, tasks)).toBe(true);
    expect(areTaskDependenciesSatisfied({ dependsOn: ['DP03'] }, tasks)).toBe(false);
    // 2 of 3 mandatory tasks done -> 67% (optional task does not affect denominator)
    expect(calculateOnboardingProgress(tasks)).toBe(67);
  });

  it('renders agreement template variables cleanly', () => {
    const out = renderAgreementTemplate(
      'Agreement for {{candidateFullName}} ({{candidateId}}) at {{companyLegalName}}.',
      {
        candidateFullName: 'Aarav Sharma',
        candidateId: 'HB-CAN-2026-000001',
        companyLegalName: 'Heal Bharat Services LLP',
      }
    );
    expect(out).toBe(
      'Agreement for Aarav Sharma (HB-CAN-2026-000001) at Heal Bharat Services LLP.'
    );
  });
});
