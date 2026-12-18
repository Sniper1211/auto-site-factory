import { describe, expect, it } from 'vitest';
import { ALLOWED_TRANSITIONS, InvalidProjectTransitionError, assertTransition, canTransition } from '@asf/db';

describe('project state machine', () => {
  it('allows the documented main path', () => {
    const path = [
      'draft',
      'researching',
      'scored',
      'shortlisted',
      'spec_ready',
      'generating',
      'auditing',
      'preview_ready',
      'release_ready',
      'deployed',
      'monitoring',
      'maintenance',
    ] as const;
    for (let i = 0; i < path.length - 1; i += 1) {
      expect(canTransition(path[i], path[i + 1])).toBe(true);
    }
  });

  it('never lets blocked jump directly to release_ready or preview_ready', () => {
    expect(canTransition('blocked', 'release_ready')).toBe(false);
    expect(canTransition('blocked', 'preview_ready')).toBe(false);
    expect(canTransition('blocked', 'auditing')).toBe(true);
    expect(canTransition('blocked', 'generating')).toBe(true);
  });

  it('archived is terminal', () => {
    expect(ALLOWED_TRANSITIONS.archived).toEqual([]);
    expect(canTransition('archived', 'draft')).toBe(false);
  });

  it('paused allows resuming to active states but not to itself', () => {
    expect(canTransition('paused', 'spec_ready')).toBe(true);
    expect(canTransition('paused', 'deployed')).toBe(true);
    expect(canTransition('paused', 'paused')).toBe(false);
  });

  it('throws a typed error for illegal transitions', () => {
    expect(() => assertTransition('draft', 'deployed')).toThrow(InvalidProjectTransitionError);
    try {
      assertTransition('draft', 'deployed');
    } catch (error) {
      expect((error as InvalidProjectTransitionError).from).toBe('draft');
      expect((error as InvalidProjectTransitionError).to).toBe('deployed');
    }
  });

  it('no state has an accidental self-loop', () => {
    for (const [from, list] of Object.entries(ALLOWED_TRANSITIONS)) {
      expect(list).not.toContain(from);
    }
  });
});
