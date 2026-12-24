import type { CapsuleSize, FocusState } from '../types';
import type { ResolvedLocale } from './i18n';

export interface CapsuleToolbarLayoutInput {
  capsuleSize: CapsuleSize;
  capsuleWidth: number;
  locale: ResolvedLocale;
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
}

export interface CapsuleToolbarLayout {
  denseContainer: boolean;
  tightIcons: boolean;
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
  const containerPadX = state.denseContainer ? 12 : 16; // px-1.5 vs px-2
  const gapPx = state.denseContainer ? 2 : 4; // gap-0.5 vs gap-1
  const iconBtnW = state.tightIcons ? 16 : 20; // p-0.5 vs p-1 around 12px icon
  const checkBtnW = state.tightIcons ? 18 : 22; // p-0.5 vs p-1 around 14px icon

  const items: number[] = [];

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
 * core controls (pause/play, complete, dock/collapse, expand) are never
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
    denseContainer: isCompact,
    tightIcons: isCompact,
    // In single-task compact mode, the main pill already exposes the subtask counter
    showSubtasksButton: input.hasSubtasks && (!isCompact || input.hasCarousel),
    showSubtaskCount: !isCompact && input.hasSubtasks,
    showFocusStateBadge: input.hasFocusState,
    compactFocusStateLabel: !isLarge,
    showSourceButton: input.hasSource,
    showNoteUrlButton: input.hasNoteUrl,
  };

  let estimatedWidth = estimateLayoutWidth(input, state);

  const tryStep = (mutate: () => boolean) => {
    if (estimatedWidth <= maxWidth) return;
    if (mutate()) {
      estimatedWidth = estimateLayoutWidth(input, state);
    }
  };

  // Step 1: Drop duplicate subtask count text (main pill or tooltip shows it)
  tryStep(() => {
    if (!state.showSubtaskCount) return false;
    state.showSubtaskCount = false;
    return true;
  });

  // Step 2: Tighten container gap/padding
  tryStep(() => {
    if (state.denseContainer) return false;
    state.denseContainer = true;
    return true;
  });

  // Step 3: Shorten focus state label ("休息中" -> "休息")
  tryStep(() => {
    if (state.compactFocusStateLabel) return false;
    state.compactFocusStateLabel = true;
    return true;
  });

  // Step 4: Tighten icon button padding (p-1 -> p-0.5)
  tryStep(() => {
    if (state.tightIcons) return false;
    state.tightIcons = true;
    return true;
  });

  // Step 5: Hide lowest-priority secondary buttons only if still over budget
  tryStep(() => {
    if (!state.showNoteUrlButton) return false;
    state.showNoteUrlButton = false;
    return true;
  });

  // When only 1 task is focused, the pill below already has the subtask counter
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
