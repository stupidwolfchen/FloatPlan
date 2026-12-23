import { describe, expect, it } from 'vitest';
import {
  buildColophonCopy,
  buildEmotionalMoodStamp,
  buildSocialCaption,
  resolveShowBrandColophon,
  getShareLayout,
  SHARE_CARD_LAYOUTS,
  SHARE_CARD_THEMES,
  type TrajectoryShareData,
} from './trajectoryShareCard';

function makeSampleData(overrides: Partial<TrajectoryShareData> = {}): TrajectoryShareData {
  return {
    rangeDays: 7,
    logicalToday: '2026-12-11',
    locale: 'zh-CN',
    totalFocusedSec: 15600, // 4h 20m
    totalCompleted: 9,
    totalSubtasksDone: 14,
    highPriorityDone: 3,
    activeDays: 5,
    streakDays: 3,
    peakWindowLabel: '上午',
    peakWindowRange: '09:00–12:00',
    echoInsight: '节奏沉稳',
    buckets: [],
    highlights: [
      { title: '机密项目架构评审', dateLabel: '今天 10:30', focusedSec: 3600, priority: 'P0' },
    ],
    ...overrides,
  };
}

describe('trajectoryShareCard', () => {
  it('locks Echo Poster to the warm gallery paper theme (never dark)', () => {
    expect(SHARE_CARD_THEMES.map((t) => t.id)).toEqual(['warm-paper']);
    expect(SHARE_CARD_THEMES[0].isDark).toBe(false);
    expect(SHARE_CARD_THEMES[0].bgTop).toBe('#F9F7F2');
  });

  it('provides both mobile (3:4) and desktop (16:9) share card layouts', () => {
    expect(SHARE_CARD_LAYOUTS.map((l) => l.id)).toEqual(['mobile', 'desktop']);
    expect(getShareLayout('mobile')).toMatchObject({ width: 900, height: 1200, aspectRatio: '3 / 4' });
    expect(getShareLayout('desktop')).toMatchObject({ width: 1600, height: 900, aspectRatio: '16 / 9' });
    expect(getShareLayout(undefined).id).toBe('mobile');
  });

  it('generates gentle emotional stamp even when empty', () => {
    const stamp = buildEmotionalMoodStamp(
      makeSampleData({ totalCompleted: 0, totalFocusedSec: 0, highPriorityDone: 0, streakDays: 0, activeDays: 0 }),
    );
    expect(stamp.badge).toBe('静水留白');
    expect(stamp.poeticNote).toContain('微澜');
  });

  it('celebrates steady streaks and high-priority milestones', () => {
    const streakStamp = buildEmotionalMoodStamp(makeSampleData({ streakDays: 6 }));
    expect(streakStamp.badge).toBe('静水深流');

    const keyStamp = buildEmotionalMoodStamp(makeSampleData({ streakDays: 2, highPriorityDone: 3 }));
    expect(keyStamp.badge).toBe('笃定破浪');
  });

  it('respects privacy mode by omitting task titles in social captions while keeping Floating Todo branding', () => {
    const data = makeSampleData();
    const publicMoments = buildSocialCaption(data, 'moments', false);
    const privateMoments = buildSocialCaption(data, 'moments', true);
    const xhsCaption = buildSocialCaption(data, 'xiaohongshu', true);

    expect(publicMoments).toContain('机密项目架构评审');
    expect(privateMoments).not.toContain('机密项目架构评审');
    expect(privateMoments).toContain('微澜待办 Floating Todo');
    expect(xhsCaption).toContain('#微澜待办');
    expect(xhsCaption).not.toContain('机密项目架构评审');
  });

  it('enables minimal brand colophon by default and allows 1-click disabling', () => {
    expect(resolveShowBrandColophon()).toBe(true);
    expect(resolveShowBrandColophon({ showBrandColophon: undefined })).toBe(true);
    expect(resolveShowBrandColophon({ showBrandColophon: true })).toBe(true);
    expect(resolveShowBrandColophon({ showBrandColophon: false })).toBe(false);

    const zhCopy = buildColophonCopy('zh-CN');
    expect(zhCopy.brand).toBe('微澜待办 · Floating Todo');
    expect(zhCopy.searchHint).toContain('微澜待办');

    const enCopy = buildColophonCopy('en');
    expect(enCopy.brand).toBe('微澜待办 · Floating Todo');
    expect(enCopy.searchHint).toContain('FloatPlan');
  });
});
