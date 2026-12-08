import type { AppLanguage, CapsuleSize, ReminderPosition } from '../types';

export type ResolvedLocale = 'zh-CN' | 'en';

export function resolveLocale(lang?: AppLanguage | string | null): ResolvedLocale {
  if (lang === 'en') return 'en';
  if (lang === 'zh-CN') return 'zh-CN';
  if (typeof navigator !== 'undefined' && navigator.language) {
    return navigator.language.toLowerCase().startsWith('zh') ? 'zh-CN' : 'en';
  }
  return 'zh-CN';
}

export function getMessages(locale: ResolvedLocale) {
  const isEn = locale === 'en';

  return {
    app: {
      loading: isEn ? 'Loading FloatPlan...' : '正在加载 FloatPlan...',
      loadFailed: isEn ? 'FloatPlan failed to load' : 'FloatPlan 加载失败',
      retry: isEn ? 'Retry' : '重试',
      undo: isEn ? 'Undo' : '撤销',
      completedUndo: (title: string) => (isEn ? `Completed "${title}"` : `已完成「${title}」`),
      deletedUndo: (title: string) => (isEn ? `Deleted "${title}"` : `已删除「${title}」`),
      previewPeriodicTitle: isEn
        ? 'Take a stretch & hydrate (Interactive Preview)'
        : '久坐休息，起来活动一下（交互预览）',
      previewPeriodicSubtitle: (min: number) =>
        isEn ? `Periodic · Every ${min}m` : `定期提醒 · 每 ${min} 分钟`,
      previewDefaultTask: isEn
        ? 'Ship FloatPlan parallel focus workflow'
        : '完成 FloatPlan 核心交互设计',
      previewTaskSubtitle: isEn
        ? 'Urgent task due in 10 minutes'
        : '紧急任务即将到期（10 分钟后截止）',
      previewTaskBannerSubtitle: isEn
        ? 'Preview: Urgent task due in 10 minutes'
        : '预览：紧急任务即将到期（10 分钟后截止）',
      previewOsTitle: isEn ? 'FloatPlan Urgent Alert (Preview)' : 'FloatPlan 紧急提醒（预览）',
      previewOsBody: (title: string) =>
        isEn ? `"${title}" is due in 10 minutes` : `「${title}」将在 10 分钟后到期`,
    },

    panel: {
      headerTitleTooltip: isEn
        ? 'Drag to move, double-click blank area to collapse to capsule'
        : '拖拽移动窗口，双击空白处收起为胶囊',
      sortSmart: isEn ? 'Smart' : '智能',
      sortManual: isEn ? 'Manual' : '手动',
      sortTitle: isEn ? 'Toggle Smart / Manual sort' : '切换智能排序 / 手动排序',
      clickThroughTitle: (sc: string) =>
        isEn ? `Click-through lock (${sc})` : `鼠标穿透锁定 (${sc})`,
      muteTitleMuted: isEn ? 'Reminders muted (click to manage)' : '提醒已屏蔽（点击管理）',
      muteTitleActive: isEn ? 'Mute reminders / Do Not Disturb' : '提醒屏蔽 / 免打扰',
      mute1h: isEn ? 'Mute 1h' : '静音 1 小时',
      mute2h: isEn ? 'Mute 2h' : '静音 2 小时',
      muteToday: isEn ? 'Mute all today' : '今日屏蔽全部提醒',
      muteForever: isEn ? 'Mute indefinitely' : '持续屏蔽',
      muteOff: isEn ? 'Resume reminders' : '恢复提醒',
      settingsTitle: isEn ? 'Preferences & Data Backup' : '偏好设置与备份',
      collapseCapsule: isEn ? 'Dock' : '胶囊',
      collapseCapsuleTitle: isEn ? 'Collapse to Focus Capsule' : '收起为桌面专注胶囊',
      clickThroughPrefix: isEn ? 'Click-through lock active. Press ' : '已开启鼠标穿透锁定，按 ',
      clickThroughSuffix: isEn ? ' or tray menu to unlock.' : ' 或托盘菜单解除',

      periodicLabel: (min: number) =>
        isEn ? `Periodic · Every ${min}m` : `定期提醒 · 每 ${min} 分钟`,
      gotIt: isEn ? 'Got it' : '知道了',
      snooze10m: isEn ? 'Snooze 10m' : '延后 10m',
      closePreview: isEn ? 'Close Preview' : '关闭预览',
      taskOverdue: isEn ? 'Task Overdue' : '任务已逾期',
      taskDueSoon: isEn ? 'Urgent Task Due Soon' : '紧急任务即将到期',
      focusNow: isEn ? 'Focus Now' : '立即专注',
      defer1h: isEn ? 'Defer 1h' : '顺延 1h',

      rolloverPrefix: isEn ? 'Carried over ' : '昨日遗留 ',
      rolloverSuffix: isEn ? ' unfinished' : ' 项未完成',
      moveAll: isEn ? 'Move All' : '全部移入',
      ignoreAll: isEn ? 'Dismiss' : '忽略',

      focusStripExpand: isEn ? 'Expand parallel focus list' : '展开并行专注列表',
      focusStripCollapse: isEn ? 'Collapse parallel focus list' : '收起并行专注列表',
      focusStripTitle: (count: number) =>
        isEn ? `Parallel Focus (${count}/4)` : `并行专注中（${count}/4）`,
      collapseToCapsuleBtn: isEn ? 'To Capsule' : '收起为胶囊',
      pause: isEn ? 'Pause' : '暂停',
      resume: isEn ? 'Resume' : '继续',
      complete: isEn ? 'Done' : '完成',
      removeFocus: isEn ? 'Unfocus' : '移出专注',
      stateFocusing: isEn ? 'Active' : '专注',
      stateWaiting: isEn ? 'Wait AI' : '等AI',
      stateAttention: isEn ? 'Action' : '待介入',
      cycleFocusStateTitle: isEn
        ? 'Cycle slot state: Active → Waiting → Needs Attention'
        : '切换槽位状态：专注中 → 等待外部 → 待我介入',
      jumpSourceTitle: (app?: string | null) =>
        isEn
          ? `Switch to ${app || 'source window'}`
          : `一键切回 ${app || '来源窗口'}`,

      inlinePlaceholder: isEn
        ? 'Add task (e.g. API sync 14:00-16:00 !p0)...'
        : '添加今日任务（可输入或点选属性）...',
      addTaskBtn: isEn ? 'Add task' : '添加任务',
      priorityLabel: isEn ? 'Priority' : '优先级',
      durationLabel: isEn ? 'Est.' : '时长',
      durationPlaceholder: isEn ? '1.5' : '如 1.5',
      collapseOptions: isEn ? 'Collapse' : '收起选项',

      capacityLabel: isEn ? 'Daily Workload' : '今日工时负荷',
      overloadTag: (fmt: string) => (isEn ? `Over +${fmt}` : `超载 +${fmt}`),
      availableTag: (fmt: string) => (isEn ? `${fmt} left` : `余 ${fmt}`),
      fullTag: isEn ? 'Full' : '已满载',
      spentLegend: (fmt: string) => (isEn ? `Spent ${fmt}` : `已投入 ${fmt}`),
      remainingLegend: (fmt: string) => (isEn ? `Planned ${fmt}` : `剩余 ${fmt}`),
      unestimatedShort: (n: number) => (isEn ? `${n} unestimated` : `${n}未估时`),
      inferredShort: (n: number) => (isEn ? `${n} inferred` : `${n}时段推算`),
      crossDayShort: (n: number) => (isEn ? `${n} cross-day` : `${n}跨天`),
      capacityTooltip: (c: {
        spent: string;
        actual: string;
        remaining: string;
        overload: string | null;
        available: string;
        inferredCount: number;
        crossDayCount: number;
        unestimatedCount: number;
      }) =>
        [
          isEn
            ? `Spent / done: ${c.spent} (actual focus ${c.actual})`
            : `已投入/已完成：${c.spent}（其中实际专注 ${c.actual}）`,
          isEn ? `Remaining planned: ${c.remaining}` : `剩余待办预估：${c.remaining}`,
          c.overload !== null
            ? isEn
              ? `Over capacity: +${c.overload}`
              : `超出上限：+${c.overload}`
            : isEn
              ? `Capacity left: ${c.available}`
              : `剩余可用容量：${c.available}`,
          c.inferredCount > 0
            ? isEn
              ? `${c.inferredCount} estimated from today's time range`
              : `含 ${c.inferredCount} 项由当日时段自动推算工时`
            : null,
          c.crossDayCount > 0
            ? isEn
              ? `${c.crossDayCount} cross-day (prorated per day)`
              : `含 ${c.crossDayCount} 项跨天任务（按天均摊）`
            : null,
          c.unestimatedCount > 0
            ? isEn
              ? `${c.unestimatedCount} pending without estimate or timer`
              : `另有 ${c.unestimatedCount} 项未估时且未计时的待办`
            : null,
        ]
          .filter(Boolean)
          .join('\n'),
      capacityCrossDayTip: isEn
        ? 'Cross-day tasks are prorated evenly across spanned days'
        : '跨天任务已按跨越天数均摊计入今日容量负荷',
      unestimated: (n: number) => (isEn ? `${n} unestimated` : `另有 ${n} 项未估时`),
      crossDayProrated: (n: number) =>
        isEn ? `${n} cross-day (prorated)` : `含 ${n} 项跨天(已按天均摊)`,

      emptyListPrefix: isEn ? 'All caught up! Press ' : '今日待办已清空，按 ',
      emptyListSuffix: isEn ? ' to capture anytime.' : ' 随时录入',

      completeTaskTitle: isEn ? 'Complete task' : '完成任务',
      editPropsTitle: isEn
        ? 'Click to edit priority, estimate or time range'
        : '点击编辑优先级、时长或时间范围',
      editEstimateTitle: isEn ? 'Click to edit estimate' : '点击修改预估时长',
      wheelEstimateTitle: isEn
        ? 'Scroll wheel ±5m · Click to edit'
        : '滚轮微调 ±5m · 点击编辑',
      editStartTitle: isEn ? 'Click to edit start time' : '点击修改开始时间',
      editDueTitle: isEn ? 'Click to edit due time' : '点击修改截止时间',
      startPrefix: isEn ? 'Start ' : '开始 ',
      duePrefix: isEn ? 'Due ' : '截止 ',
      overdueSuffix: isEn ? ' · Overdue' : ' · 已逾期',
      spanDays: (days: number, shareFmt: string) =>
        isEn
          ? `${days}d span${shareFmt ? ` · ${shareFmt}/d` : ''}`
          : `跨 ${days} 天${shareFmt ? ` · 今日均摊 ${shareFmt}` : ''}`,
      subtasksLabel: (done: number, total: number) =>
        isEn ? `Subtasks ${done}/${total}` : `子任务 ${done}/${total}`,

      startFocusTitle: isEn ? 'Start focus' : '开始专注',
      pauseFocusTitle: isEn ? 'Pause focus' : '暂停专注',
      defer1hTitle: isEn ? 'Defer 1 hour' : '顺延 1 小时',
      moveTomorrowTitle: isEn ? 'Move to tomorrow' : '移到明天',
      copyTaskTitle: isEn ? 'Copy task & subtasks' : '复制任务与子任务文本',
      manageSubtasksTitle: isEn ? 'Manage subtasks' : '管理子任务',
      deleteTaskTitle: isEn ? 'Delete task' : '删除任务',

      cancel: isEn ? 'Cancel' : '取消',
      save: isEn ? 'Save' : '保存',
      toggleSubtaskTitle: isEn ? 'Toggle subtask' : '切换子任务状态',
      deleteSubtaskTitle: isEn ? 'Delete subtask' : '删除子任务',
      addSubtaskPlaceholder: isEn ? 'Add subtask, Enter...' : '添加子任务，按 Enter...',
      addSubtaskBtn: isEn ? 'Add' : '添加',

      completedTitle: (n: number) => (isEn ? `Completed (${n})` : `已完成（${n}）`),
      restorePendingTitle: isEn ? 'Restore to pending' : '恢复为待办',
      actualLabel: (fmt: string, estFmt: string | null) =>
        isEn
          ? `Actual ${fmt}${estFmt ? ` / Est ${estFmt}` : ''}`
          : `实际 ${fmt}${estFmt ? ` / 预估 ${estFmt}` : ''}`,
    },

    capsule: {
      gotIt: isEn ? 'Got it' : '知道了',
      snooze10mTitle: isEn ? 'Snooze 10 minutes' : '延后 10 分钟',
      noFocus: isEn ? 'FloatPlan · Idle' : 'FloatPlan · 暂无专注',
      expand: isEn ? 'Expand' : '展开',
      pauseFocusTitle: isEn ? 'Pause focus' : '暂停专注',
      resumeFocusTitle: isEn ? 'Resume focus' : '继续专注',
      pause: isEn ? 'Pause' : '暂停',
      resume: isEn ? 'Resume' : '继续',
      completeTitle: isEn ? 'Complete current task' : '完成当前任务',
      complete: isEn ? 'Done' : '完成',
      subtasksTitle: isEn ? 'View or toggle subtasks' : '查看或切换子任务',
      subtasksEmptyLabel: isEn ? 'Subtasks' : '子任务',
      extend10mTitle: isEn ? 'Extend 10 minutes' : '延长 10 分钟',
      expandPanelTitle: isEn ? 'Expand Main Panel' : '展开主面板',
      focusing: isEn ? 'Focusing' : '正在处理',
      paused: isEn ? 'Paused' : '已暂停',
      waitingExternal: isEn ? 'Waiting' : '等外部',
      needsAttention: isEn ? 'Action' : '待介入',
      stateFocusingShort: isEn ? 'Focus' : '专注',
      stateWaitingShort: isEn ? 'Wait' : '等AI',
      stateAttentionShort: isEn ? 'Alert' : '介入',
      cycleStateTitle: isEn
        ? 'Switch slot state (Focusing / Waiting / Needs Attention)'
        : '切换槽位状态（专注中 / 等待外部 / 待我介入）',
      jumpSourceTitle: (app?: string | null) =>
        isEn ? `Jump back to ${app || 'source window'}` : `切回 ${app || '来源窗口'}`,
      jumpSourceBtn: (app?: string | null) =>
        isEn ? `${app || 'Back'}` : `切回${app ? ` ${app}` : ''}`,
      remainingTimerTitle: isEn ? 'Remaining estimated countdown' : '剩余预估倒计时',
      elapsedTimerTitle: isEn ? 'Elapsed focus time' : '累计专注时长',
      openSubtasksTitle: isEn ? 'Click to expand subtasks' : '点击展开子任务',
      timeProgressTitle: isEn ? 'Estimated time progress' : '预估时间进度',
      unfocus: isEn ? 'Unfocus' : '移出专注',
      subtaskProgressTitle: (done: number, total: number) =>
        isEn ? `Subtasks (${done}/${total})` : `子任务进度（${done}/${total}）`,
      collapseSubtasksTitle: isEn ? 'Collapse subtasks' : '收起子任务',
      noSubtasksHint: isEn ? 'No subtasks yet — add one below' : '暂无子任务，可直接添加',
      addSubtaskPlaceholder: isEn ? 'Add subtask, Enter...' : '添加子任务，按 Enter...',
      allSubtasksDone: isEn ? 'All subtasks completed' : '子任务已全部完成',
      completeMainTask: isEn ? 'Finish Task' : '完成主任务',
      pinCapsuleTitle: isEn ? 'Pin capsule open (disable auto-hide)' : '固定胶囊（暂停贴边自动半隐）',
      unpinCapsuleTitle: isEn ? 'Unpin (resume auto-hide)' : '取消固定（恢复自动半隐）',
      collapseEdgeTitle: isEn ? 'Collapse to edge strip' : '收起为边缘微光条',
      hoverToExpandTitle: isEn ? 'Hover to expand Focus Capsule' : '轻扫边缘展开专注胶囊',
      openNoteUrlTitle: isEn ? 'Open attached link' : '打开附带链接',
    },

    quickCapture: {
      placeholder: isEn
        ? 'Quick capture: e.g. Sync payment API 14:00-16:00 !p0'
        : '输入今日任务，如：联调支付接口 14:00-16:00 !p0',
      duplicateGuard: isEn
        ? 'Duplicate task submitted within 3 seconds'
        : '3 秒内请勿重复提交相同任务',
      cyclePriorityTitle: isEn ? 'Click to cycle priority' : '点击切换优先级',
      toggleRangeTitle: isEn ? 'Expand / collapse time range picker' : '展开或收起时间范围选择器',
      timeRangeBtn: isEn ? 'Time Range' : '时间范围',
      pastTimeTomorrow: (label: string) =>
        isEn ? `Passed — move to Tomorrow ${label}` : `时间已过，改为明天 ${label}`,
      startSuffix: (txt: string) => (isEn ? `From ${txt}` : `${txt} 起`),
      dueSuffix: (txt: string) => (isEn ? `By ${txt}` : `${txt} 止`),
      tomorrowPrefix: (label: string) => (isEn ? `Tomorrow ${label}` : `明天 ${label}`),
      save: isEn ? 'Save' : '保存',
      saveAndFocusHint: isEn ? 'Cmd/Ctrl+Enter to focus now' : 'Cmd/Ctrl+Enter 直入专注',
      focusSlotsFullNotice: isEn
        ? 'Saved, but 4/4 focus slots are full'
        : '任务已保存，但并行专注槽位已满 (4/4)',
      cancelTokenTitle: isEn ? 'Click or Backspace to keep as plain text' : '点击或按 Backspace 取消此解析',
      clipboardUrlHint: (preview: string) =>
        isEn
          ? `Clipboard link: ${preview} · Press Tab to attach`
          : `剪贴板链接：${preview} · 按 Tab 附带为备注`,
      clipboardErrHint: (preview: string) =>
        isEn
          ? `Clipboard snippet: ${preview} · Press Tab to attach`
          : `剪贴板片段：${preview} · 按 Tab 附带为备注`,
      attachedNoteLabel: (preview: string) =>
        isEn ? `Note: ${preview}` : `已附带备注：${preview}`,
      clearAttachedNoteTitle: isEn ? 'Remove attached note' : '移除附带备注',
    },

    timeRange: {
      today: isEn ? 'Today' : '今天',
      tomorrow: isEn ? 'Tomorrow' : '明天',
      dayAfter: isEn ? '+2d' : '后天',
      rangeLabel: isEn ? 'Range' : '时段',
      now1h: isEn ? 'Now +1h' : '现在起1h',
      morning: isEn ? 'Morning' : '上午',
      afternoon: isEn ? 'Afternoon' : '下午',
      evening: isEn ? 'Evening' : '今晚',
      clearTitle: isEn ? 'Clear start & due time' : '清除起止时间',
      clear: isEn ? 'Clear' : '清除',
      pickStartDateTitle: isEn ? 'Select start date' : '选择开始日期',
      startPlaceholder: isEn ? 'Start' : '开始',
      pickEndDateTitle: isEn ? 'Select end date (supports cross-day)' : '选择结束日期（支持跨天）',
      endPlaceholder: isEn ? 'End' : '结束',
      crossDayBtn: isEn ? '+Day' : '+天',
      crossDayTitle: isEn ? 'Set cross-day end date' : '设为跨天结束',
      spanBadge: (days: number, rangeStr: string | null) => {
        if (isEn) {
          return `${days > 1 ? `${days}d span` : ''}${days > 1 && rangeStr ? ' · ' : ''}${rangeStr ?? ''}`;
        }
        return `${days > 1 ? `跨${days}天` : ''}${days > 1 && rangeStr ? ' · ' : ''}${rangeStr ?? ''}`;
      },
      startDateHeader: isEn ? 'Start Date' : '开始日期',
      endDateHeader: isEn ? 'End Date' : '结束日期',
      prevDayTitle: isEn ? 'Previous day' : '前一天',
      nextDayTitle: isEn ? 'Next day' : '后一天',
      pickStartTimeHeader: isEn ? 'Pick or type start time' : '选择或输入开始时间',
      pickEndTimeHeader: isEn ? 'Pick or type end time' : '选择或输入结束时间',
      nowBtn: isEn ? 'Now' : '此刻',
    },

    settings: {
      title: isEn ? 'Preferences' : '偏好设置',
      backTitle: isEn ? 'Back to tasks' : '返回任务列表',
      dbOk: isEn ? 'SQLite OK' : 'SQLite 正常',
      dbErr: isEn ? 'SQLite Error' : 'SQLite 异常',
      tabs: {
        appearance: isEn ? 'Look' : '外观',
        reminders: isEn ? 'Alerts' : '提醒',
        shortcuts: isEn ? 'Keys' : '快捷键',
        general: isEn ? 'General' : '通用',
      },
      capsuleSizes: [
        { value: 'compact' as CapsuleSize, label: isEn ? 'Compact' : '紧凑', hint: '224×30' },
        { value: 'standard' as CapsuleSize, label: isEn ? 'Standard' : '标准', hint: '264×34' },
        { value: 'large' as CapsuleSize, label: isEn ? 'Large' : '宽大', hint: '328×40' },
      ],
      reminderPositions: [
        { value: 'top-right' as ReminderPosition, label: isEn ? 'Top Right' : '右上角' },
        { value: 'top-left' as ReminderPosition, label: isEn ? 'Top Left' : '左上角' },
        { value: 'top-center' as ReminderPosition, label: isEn ? 'Top Center' : '顶部居中' },
        { value: 'bottom-right' as ReminderPosition, label: isEn ? 'Bottom Right' : '右下角' },
        { value: 'bottom-left' as ReminderPosition, label: isEn ? 'Bottom Left' : '左下角' },
        { value: 'custom' as ReminderPosition, label: isEn ? 'Custom (Drag)' : '自定义(拖拽)' },
      ],
      panelOpacity: isEn ? 'Panel Opacity' : '面板透明度',
      capsuleOpacity: isEn ? 'Capsule Opacity' : '时间胶囊透明度',
      capsuleHoverHint: isEn ? 'Brightens on hover' : '悬停自动轻微提亮',
      capsuleSizeLabel: isEn ? 'Capsule Size' : '时间胶囊尺寸',
      capsulePreviewStatus: isEn ? 'Focus' : '专注',
      capsulePreviewTitle: isEn ? 'Ship core API sync' : '完成核心接口联调',
      capsulePreviewCaption: (hint: string, pct: number) =>
        isEn
          ? `1:1 live preview · ${hint}px · opacity ${pct}%`
          : `1:1 实时预览 · ${hint}px · 透明度 ${pct}%`,
      capsuleTimerLabel: isEn ? 'Show Focus Timer on Capsule' : '胶囊显示专注计时',
      capsuleTimerHint: isEn
        ? 'Countdown when estimated, elapsed timer otherwise'
        : '有预估显示倒计时，无预估显示正计时',
      capsuleAutoHideLabel: isEn
        ? 'Auto-Hide Docked Capsule (5s)'
        : '贴边 5 秒自动半隐为微光条',
      capsuleAutoHideHint: isEn
        ? 'Dock capsule to left, right or top edge; hover strip to pop out'
        : '拖拽贴近屏幕左/右/顶边后，失焦 5 秒收起为 4px 呼吸灯条',
      fullscreenOverlayLabel: isEn
        ? 'Show Above Fullscreen Apps (macOS)'
        : '全屏应用上方显示（macOS）',
      fullscreenOverlayHint: isEn
        ? 'Applies to Focus Capsule, Quick Capture & Reminders'
        : '含时间胶囊、极速录入与独立提醒浮窗',
      panelSizeLabel: isEn ? 'Main Panel Size' : '主面板尺寸',
      panelSizeHint: isEn ? 'Drag window edges to resize and remember' : '拖拽边缘可自由调整并记忆',
      resetSizeBtn: isEn ? 'Reset 420×660' : '恢复 420×660',
      resetSizeNotice: isEn
        ? 'Restored default window size (420×660)'
        : '已恢复默认窗口尺寸 (420×660)',

      remindersStatusTitle: isEn ? 'Alerts & DND' : '提醒与免打扰',
      mutedForever: isEn ? 'Muted' : '持续屏蔽',
      mutedUntil: (t: string) => (isEn ? `Muted til ${t}` : `静音至 ${t}`),
      alertsEnabled: isEn ? 'Active' : '已开启',
      soundLabel: isEn ? 'Sound' : '提示音',
      popupPositionLabel: isEn ? 'Popup Position' : '浮窗位置',
      previewPeriodicBtn: isEn ? 'Preview Break' : '预览定期提醒',
      previewTaskBtn: isEn ? 'Preview Alert' : '预览任务告警',
      mute1h: isEn ? '1h' : '静音 1h',
      mute2h: isEn ? '2h' : '静音 2h',
      muteToday: isEn ? 'Today' : '今日屏蔽',
      muteForever: isEn ? 'Indefinite' : '持续屏蔽',
      unmuteBtn: isEn ? 'Resume' : '恢复提醒',

      periodicSectionTitle: isEn ? 'Periodic Break Rules' : '定期休息提醒',
      periodicSectionHint: isEn ? 'Floating card only' : '仅悬浮轻提示',
      addRuleBtn: isEn ? 'Add' : '新增',
      noRulesHint: isEn ? 'No periodic reminder rules' : '暂无定期提醒规则',
      defaultRuleTitle: isEn ? 'Stand up and hydrate' : '喝水休息一下',
      deleteRuleTitle: isEn ? 'Delete rule' : '删除规则',
      everyPrefix: isEn ? 'Every' : '每',
      minSuffix: isEn ? 'min' : '分',
      weekdaysLabel: isEn ? 'Weekdays' : '工作日',

      shortcutsTitle: isEn ? 'Global Shortcuts' : '全局快捷键',
      shortcutsHint: isEn
        ? 'Click a keycap and press a combo (Cmd/Ctrl/Alt + Key). Esc cancels.'
        : '点击右侧胶囊后按下新组合键（需含 Cmd/Ctrl/Alt），Esc 取消',
      resetShortcutsBtn: isEn ? 'Defaults' : '恢复默认',
      shortcutLabels: {
        quickCapture: isEn ? 'Quick Capture' : '极速录入浮窗',
        clickThrough: isEn ? 'Click-Through Lock' : '鼠标穿透锁定',
        toggleMode: isEn ? 'Panel / Capsule' : '切换面板 / 胶囊',
      },
      pressShortcutPrompt: isEn ? 'Press keys...' : '请按下组合键...',
      shortcutUpdated: (s: string) => (isEn ? `Shortcut updated to ${s}` : `已更新快捷键为 ${s}`),
      shortcutResetOk: isEn ? 'Restored default global shortcuts' : '已恢复默认全局快捷键',

      languageLabel: isEn ? 'Interface Language' : '界面语言',
      languageHint: isEn ? 'Auto follows OS locale' : '默认跟随系统语言',
      languageOptions: [
        { value: 'auto' as AppLanguage, label: isEn ? 'Auto' : '自动' },
        { value: 'zh-CN' as AppLanguage, label: '中文' },
        { value: 'en' as AppLanguage, label: 'English' },
      ],
      dailyCapacityLabel: isEn ? 'Daily Capacity Cap' : '每日容量上限',
      dailyCapacityHint: isEn ? 'Used to detect overload' : '用于判断今日是否超载',
      rolloverHourLabel: isEn ? 'Day Rollover Hour' : '跨日结转时间点',
      rolloverHourHint: isEn ? 'Late-night tasks count toward previous day' : '凌晨该时刻前任务仍归属前一天',
      autostartLabel: isEn ? 'Launch at Login' : '开机自动启动',
      autostartHint: isEn ? 'Start quietly in background' : '登录系统后后台静默启动',
      sqliteTitle: isEn ? 'Local SQLite Storage' : '本地 SQLite 存储',
      sqliteStatus: (ok: boolean, count: number) =>
        isEn
          ? `${ok ? 'Healthy' : 'Error'} · ${count} snapshots`
          : `${ok ? '正常' : '异常'} · ${count} 份快照`,
      lastBackup: (at: string) =>
        isEn ? `Last snapshot: ${at} (7-day retention)` : `最近快照：${at}（保留最近 7 天）`,
      exportMdBtn: 'Markdown',
      exportJsonBtn: isEn ? 'Export JSON' : '导出 JSON',
      importJsonBtn: isEn ? 'Import JSON' : '导入 JSON',
      exportedNotice: (p: string) => (isEn ? `Exported to ${p}` : `已导出到 ${p}`),
      importedNotice: (c: number) => (isEn ? `Imported ${c} tasks` : `已导入 ${c} 条任务`),
      aiTitle: isEn ? 'AI Tool Integration' : 'AI 工具接入',
      aiSubtitle: isEn ? 'Local HTTP API · MCP · CLI' : '本地 HTTP API + MCP + CLI',
      aiStatusRunning: (host: string, port: number) =>
        isEn ? `Running · ${host}:${port}` : `运行中 ${host}:${port}`,
      aiStatusStopped: isEn ? 'Stopped' : '未启动',
      aiStatusDisabled: isEn ? 'Disabled' : '已关闭',
      aiEnableLabel: isEn ? 'Enable Local AI API' : '启用本地 AI 接口',
      aiEnableHint: isEn
        ? 'Loopback 127.0.0.1 only · Bearer Token auth'
        : '仅监听 127.0.0.1，需 Bearer Token 鉴权',
      aiTokenLabel: 'Bearer Token',
      aiTokenShowTitle: isEn ? 'Show token' : '显示 Token',
      aiTokenHideTitle: isEn ? 'Hide token' : '隐藏 Token',
      aiTokenCopyTitle: isEn ? 'Copy token' : '复制 Token',
      aiTokenRegenerateTitle: isEn ? 'Regenerate token' : '重置 Token',
      aiTokenRegenConfirmText: isEn
        ? 'Reset token? Existing clients must update.'
        : '确认重置 Token？旧配置需更新。',
      aiTokenConfirmBtn: isEn ? 'Confirm' : '确认',
      aiTokenCancelBtn: isEn ? 'Cancel' : '取消',
      aiCopyMcpBtn: isEn ? 'Copy MCP JSON' : '复制 MCP 配置',
      aiCopyCliBtn: isEn ? 'Copy CLI Command' : '复制 CLI 命令',
      aiCopyCurlBtn: isEn ? 'Copy HTTP curl' : '复制 curl 示例',
      aiCopiedLabel: isEn ? 'Copied' : '已复制',
      aiCopiedNotice: (label: string) => (isEn ? `Copied: ${label}` : `已复制：${label}`),
      aiTokenRegeneratedNotice: isEn ? 'Bearer token regenerated' : '已重置 Bearer Token',
      aiLoadError: isEn
        ? 'Failed to load AI integration status'
        : '无法获取 AI 接口状态',
      aiCopyError: isEn
        ? 'Clipboard write failed in current context'
        : '当前环境无法写入剪贴板',
      aiRegenError: isEn ? 'Failed to regenerate token' : '重置 Token 失败',
    },

    reminderPopup: {
      defaultSubtitle: isEn ? 'FloatPlan Reminder' : 'FloatPlan 提醒',
      previewBadge: isEn ? 'Preview' : '预览',
      loadingBody: isEn ? 'Loading reminder...' : '正在加载提醒内容...',
      closeTitle: isEn ? 'Dismiss (Esc)' : '关闭提醒 (Esc)',
      focusNow: isEn ? 'Focus Now' : '立即专注',
      defer1h: isEn ? 'Defer 1h' : '顺延 1h',
      closePreview: isEn ? 'Close' : '关闭预览',
      gotIt: isEn ? 'Got it' : '知道了',
      snooze10m: isEn ? 'Snooze 10m' : '延后 10m',
    },
  };
}
