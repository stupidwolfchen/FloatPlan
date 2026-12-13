import { describe, expect, it } from 'vitest';
import { computeCapsuleToolbarLayout } from '../capsuleToolbarLayout';
import type { CapsuleSize, FocusState } from '../../types';
import type { ResolvedLocale } from '../i18n';

const WIDTH_BY_SIZE: Record<CapsuleSize, number> = {
  compact: 240,
  standard: 280,
  large: 340,
};

describe('computeCapsuleToolbarLayout', () => {
  it('keeps spacious large toolbar with full labels when content fits', () => {
    const layout = computeCapsuleToolbarLayout({
      capsuleSize: 'large',
      capsuleWidth: 340,
      locale: 'zh-CN',
      durationText: '12h 31m',
      hasCarousel: false,
      hasSubtasks: true,
      subtaskLabel: '17/17',
      hasFocusState: false,
      focusState: 'focusing',
      focusStateShortLabel: '专注',
      hasSource: false,
      hasNoteUrl: false,
      isDocked: true,
      hasAiPulse: false,
    });

    expect(layout.showDurationPrefix).toBe(true);
    expect(layout.showSubtasksButton).toBe(true);
    expect(layout.showSubtaskCount).toBe(true);
    expect(layout.denseContainer).toBe(false);
    expect(layout.tightIcons).toBe(false);
    expect(layout.estimatedWidth).toBeLessThanOrEqual(layout.maxWidth);
  });

  it('never clips standard toolbar with long duration, subtasks, and dock pin', () => {
    const layout = computeCapsuleToolbarLayout({
      capsuleSize: 'standard',
      capsuleWidth: 280,
      locale: 'zh-CN',
      durationText: '12h 31m',
      hasCarousel: false,
      hasSubtasks: true,
      subtaskLabel: '17/17',
      hasFocusState: false,
      focusState: 'focusing',
      focusStateShortLabel: '专注',
      hasSource: false,
      hasNoteUrl: false,
      isDocked: true,
      hasAiPulse: false,
    });

    expect(layout.showDurationPrefix).toBe(false);
    expect(layout.showSubtasksButton).toBe(true);
    expect(layout.showSubtaskCount).toBe(false);
    expect(layout.estimatedWidth).toBeLessThanOrEqual(layout.maxWidth);
  });

  it('progressively degrades crowded large toolbar instead of clipping right-edge buttons', () => {
    const layout = computeCapsuleToolbarLayout({
      capsuleSize: 'large',
      capsuleWidth: 340,
      locale: 'en',
      durationText: '23h 59m',
      hasCarousel: true,
      hasSubtasks: true,
      subtaskLabel: '17/17',
      hasFocusState: true,
      focusState: 'needs_attention',
      focusStateShortLabel: 'Focus',
      hasSource: true,
      hasNoteUrl: true,
      isDocked: true,
      hasAiPulse: true,
    });

    expect(layout.estimatedWidth).toBeLessThanOrEqual(layout.maxWidth);
    expect(layout.showSubtasksButton).toBe(true);
    expect(layout.showSourceButton).toBe(true);
    expect(layout.showNoteUrlButton).toBe(true);
    expect(layout.showFocusStateBadge).toBe(true);
  });

  it('stays within width budget across every size, locale, and badge permutation', () => {
    const sizes: CapsuleSize[] = ['compact', 'standard', 'large'];
    const locales: ResolvedLocale[] = ['zh-CN', 'en'];
    const states: FocusState[] = ['focusing', 'waiting', 'needs_attention'];

    for (const capsuleSize of sizes) {
      for (const locale of locales) {
        for (const focusState of states) {
          for (const hasCarousel of [false, true]) {
            for (const hasSubtasks of [false, true]) {
              for (const hasFocusState of [false, true]) {
                for (const hasSource of [false, true]) {
                  for (const hasNoteUrl of [false, true]) {
                    for (const isDocked of [false, true]) {
                      for (const hasAiPulse of [false, true]) {
                        const layout = computeCapsuleToolbarLayout({
                          capsuleSize,
                          capsuleWidth: WIDTH_BY_SIZE[capsuleSize],
                          locale,
                          durationText: '23h 59m',
                          hasCarousel,
                          hasSubtasks,
                          subtaskLabel: '99/99',
                          hasFocusState,
                          focusState,
                          focusStateShortLabel: locale === 'zh-CN' ? '专注' : 'Focus',
                          hasSource,
                          hasNoteUrl,
                          isDocked,
                          hasAiPulse,
                        });
                        expect(layout.estimatedWidth).toBeLessThanOrEqual(layout.maxWidth);
                      }
                    }
                  }
                }
              }
            }
          }
        }
      }
    }
  });
});
