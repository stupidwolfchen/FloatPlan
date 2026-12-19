import type { CapsuleSize, FocusState } from '../types';
import type { ResolvedLocale } from './i18n';

export interface CapsuleToolbarLayoutInput {
  capsuleSize: CapsuleSize;
  capsuleWidth: number;
  locale: ResolvedLocale;
  durationText: string;
  hasCarousel: boolean;
  hasSubtasks: boolean;
  subtaskLabel: string;
  hasFocusState: boolean;
  focusState: FocusState;
  focusStateShortLabel: string;
  hasSource: boolean;
  hasNoteUrl: boolean;
  isDocked: boolean;
  hasDndButton?: boolean;
  hasAiPulse: boolean;
}

export interface CapsuleToolbarLayout {
  denseContainer: boolean;
  tightIcons: boolean;
  showAiBadge: boolean;
  showDurationPrefix: boolean;
  showSubtasksButton: boolean;
  showSubtaskCount: boolean;
  showFocusStateBadge: boolean;
  compactFocusStateLabel: boolean;
  showSourceButton: boolean;
  showNoteUrlButton: boolean;
  estimatedWidth: number;
  maxWidth: number;
}

const CJK_CHAR_RE = /[\u3000-\u9fff\uf900-\ufaff]/;

function estimateTextWidth(text: string, fontSizePx: number): number {
  const scale = fontSizePx / 10;
  let width = 0;
  for (const ch of text) {
    if (CJK_CHAR_RE.test(ch)) {
      width += 10.5 * scale;
    } else if (ch === ' ') {
      width += 3.5 * scale;
    } else {
      width += 6.4 * scale;
    }
  }
  return Math.ceil(width);
}

export function getFocusStateBadgeLabel(
  focusState: FocusState,
  locale: ResolvedLocale,
  shortFocusingLabel: string,
  compact: boolean,
): string {
  const isZh = locale === 'zh-CN';
  if (focusState === 'needs_attention') {
    return isZh ? '关注' : 'Check';
  }
  if (focusState === 'waiting') {
    return isZh ? (compact ? '休息' : '休息中') : 'Break';
  }
  return shortFocusingLabel;
}

function estimateLayoutWidth(
  input: CapsuleToolbarLayoutInput,
  state: Omit<CapsuleToolbarLayout, 'estimatedWidth' | 'maxWidth'>,
): number {
  const isCompact = input.capsuleSize === 'compact';
  const durationFontPx = isCompact ? 9.5 : 10;
  const containerPadX = state.denseContainer ? 12 : 16; // px-1.5 vs px-2
  const gapPx = state.denseContainer ? 2 : 4; // gap-0.5 vs gap-1
  const iconBtnW = state.tightIcons ? 16 : 20; // p-0.5 vs p-1 around 12px icon
  const checkBtnW = state.tightIcons ? 18 : 22; // p-0.5 vs p-1 around 14px icon

  const items: number[] = [];

  if (state.showAiBadge) {
    items.push(12 + 10 + 2 + estimateTextWidth('AI', 9.5));
  }

  // Duration pill: px-1.5 (12) + dot (6) + gap (4) + optional prefix + duration
  const prefixText = input.locale === 'zh-CN' ? '今日' : 'Today';
  const prefixWidth = state.showDurationPrefix
    ? estimateTextWidth(prefixText, durationFontPx) + 4
    : 0;
  items.push(
    12 + 6 + 4 + prefixWidth + estimateTextWidth(input.durationText, durationFontPx),
  );

  if (input.hasCarousel) {
    // Two p-0.5 buttons (16px each) + gap-0.5 (2px)
    items.push(34);
  }

  // Always-present Pause/Play and Complete buttons
  items.push(iconBtnW);
  items.push(checkBtnW);

  if (state.showSubtasksButton) {
    if (state.showSubtaskCount) {
      items.push(12 + 12 + 2 + estimateTextWidth(input.subtaskLabel, 10));
    } else {
      items.push(iconBtnW);
    }
  }

  if (state.showFocusStateBadge) {
    const label = getFocusStateBadgeLabel(
      input.focusState,
      input.locale,
      input.focusStateShortLabel,
      state.compactFocusStateLabel,
    );
    const padX = isCompact || state.denseContainer ? 8 : 12;
    items.push(padX + estimateTextWidth(label, 9.5));
  }

  if (state.showSourceButton) {
    items.push(iconBtnW);
  }

  if (state.showNoteUrlButton) {
    items.push(iconBtnW);
  }

  if (input.isDocked) {
    items.push(iconBtnW);
  }

  if (input.hasDndButton) {
    items.push(iconBtnW);
  }

  // Anti-misclick visual divider (1px + margins) + Collapse to Edge and Expand to Panel buttons
  items.push(3);
  items.push(iconBtnW);
  items.push(iconBtnW);

  const itemsWidth = items.reduce((sum, w) => sum + w, 0);
  const gapsWidth = Math.max(0, items.length - 1) * gapPx;
  return containerPadX + itemsWidth + gapsWidth;
}

/**
 * Computes a progressive layout plan for the FocusCapsule hover toolbar so that
 * core controls (duration, pause/play, complete, dock/collapse, expand) are never
 * clipped by `overflow-hidden` regardless of capsule size, locale, or active badges.
 */
export function computeCapsuleToolbarLayout(
  input: CapsuleToolbarLayoutInput,
): CapsuleToolbarLayout {
  const isCompact = input.capsuleSize === 'compact';
  const isLarge = input.capsuleSize === 'large';
  // Account for root p-[1px] (2px) + pill border (2px) + subpixel safety margin (2px)
  const maxWidth = Math.max(180, input.capsuleWidth - 6);

  const state: Omit<CapsuleToolbarLayout, 'estimatedWidth' | 'maxWidth'> = {
    denseContainer: !isLarge,
    tightIcons: isCompact,
    showAiBadge: isLarge && input.hasAiPulse,
    showDurationPrefix: isLarge,
    // In single-task compact mode, the main pill already exposes the subtask counter button
    showSubtasksButton: input.hasSubtasks && (!isCompact || input.hasCarousel),
    showSubtaskCount: isLarge && input.hasSubtasks,
    showFocusStateBadge: input.hasFocusState,
    compactFocusStateLabel: !isLarge,
    showSourceButton: input.hasSource,
    showNoteUrlButton: input.hasNoteUrl && !(isCompact && input.hasCarousel),
  };

  let estimatedWidth = estimateLayoutWidth(input, state);

  const tryStep = (mutate: () => boolean) => {
    if (estimatedWidth <= maxWidth) return;
    if (mutate()) {
      estimatedWidth = estimateLayoutWidth(input, state);
    }
  };

  // Step 1: Drop redundant AI badge (capsule pill already shows AI pulse glow)
  tryStep(() => {
    if (!state.showAiBadge) return false;
    state.showAiBadge = false;
    return true;
  });

  // Step 2: Drop duplicate subtask count text (main pill or tooltip shows it)
  tryStep(() => {
    if (!state.showSubtaskCount) return false;
    state.showSubtaskCount = false;
    return true;
  });

  // Step 3: Drop "今日" / "Today" prefix on duration pill (tooltip still shows full text)
  tryStep(() => {
    if (!state.showDurationPrefix) return false;
    state.showDurationPrefix = false;
    return true;
  });

  // Step 4: Tighten container gap/padding
  tryStep(() => {
    if (state.denseContainer) return false;
    state.denseContainer = true;
    return true;
  });

  // Step 5: Shorten focus state label ("等待中" -> "等待")
  tryStep(() => {
    if (state.compactFocusStateLabel) return false;
    state.compactFocusStateLabel = true;
    return true;
  });

  // Step 6: Tighten icon button padding (p-1 -> p-0.5)
  tryStep(() => {
    if (state.tightIcons) return false;
    state.tightIcons = true;
    return true;
  });

  // Step 7: Hide lowest-priority secondary buttons only if still over budget
  tryStep(() => {
    if (!state.showNoteUrlButton) return false;
    state.showNoteUrlButton = false;
    return true;
  });

  // When only 1 task is focused, the pill below already has the subtask counter button
  tryStep(() => {
    if (!state.showSubtasksButton || input.hasCarousel) return false;
    state.showSubtasksButton = false;
    return true;
  });

  tryStep(() => {
    if (!state.showSourceButton) return false;
    state.showSourceButton = false;
    return true;
  });

  tryStep(() => {
    if (!state.showFocusStateBadge) return false;
    state.showFocusStateBadge = false;
    return true;
  });

  return {
    ...state,
    estimatedWidth,
    maxWidth,
  };
}
