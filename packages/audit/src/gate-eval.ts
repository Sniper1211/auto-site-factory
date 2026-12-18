import { canRelease, ReleaseGateInputSchema, type GateResult, type ReleaseGateInput } from '@asf/contracts';

/** Thin wrapper that re-validates the gate input before applying PRD Appendix B logic. */
export function evaluateReleaseGate(input: ReleaseGateInput): GateResult {
  const parsed = ReleaseGateInputSchema.parse(input);
  return canRelease(parsed);
}

export { canRelease };
