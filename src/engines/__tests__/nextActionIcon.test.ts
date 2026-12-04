import { NEXT_ACTION, nextActionIcon } from '../../plantStageContent';

describe('nextActionIcon', () => {
  it('matches the icon to what the tip says, not the crop', () => {
    expect(nextActionIcon(NEXT_ACTION.celery!.w2)).toBe('💧');
    expect(nextActionIcon(NEXT_ACTION.tomatoes!.w2)).toBe('💧');
    expect(nextActionIcon(NEXT_ACTION.basil!.w2)).toBe('✂️');
    expect(nextActionIcon(NEXT_ACTION.lettuce!.w8)).toBe('🧺');
    expect(nextActionIcon('Feed with an acid-forming fertilizer.')).toBe('🧪');
    expect(nextActionIcon(NEXT_ACTION.squash!.w4)).toBe('🐝');
  });

  it('never shows scissors or a basket next to watering advice', () => {
    for (const buckets of Object.values(NEXT_ACTION)) {
      for (const text of Object.values(buckets!)) {
        if (/^(Water |Keep watering|Consistent watering|Steady watering)/.test(text)) {
          expect(nextActionIcon(text)).toBe('💧');
        }
      }
    }
  });

  it('does not treat "picking up" as harvesting', () => {
    expect(nextActionIcon('New growth should be picking up. Keep watering steady.')).toBe('💧');
  });
});
