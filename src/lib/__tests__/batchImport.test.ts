import { describe, expect, it } from 'vitest';
import { parseBatchImportText } from '../batchImport';

const FIXED_NOW = new Date(2026, 11, 17, 10, 0, 0); // 2026-12-17 10:00

describe('parseBatchImportText', () => {
  it('parses plain text lines with inline NLP priority and duration', () => {
    const res = parseBatchImportText(
      ['整理发布说明 必做 18:00 30m', '预约牙医检查', ''].join('\n'),
      { logicalToday: '2026-12-17', now: FIXED_NOW },
    );
    expect(res.format).toBe('text');
    expect(res.tasks).toHaveLength(2);
    expect(res.tasks[0].title).toBe('整理发布说明');
    expect(res.tasks[0].priority).toBe('P0');
    expect(res.tasks[0].estimatedMin).toBe(30);
    expect(res.tasks[1].title).toBe('预约牙医检查');
    expect(res.tasks[1].priority).toBe('P1');
    expect(res.tasks[1].scheduledDate).toBe('2026-12-17');
  });

  it('parses Markdown checklists, attaches indented subtasks, and skips completed items by default', () => {
    const md = [
      '# 今日待办',
      '- [ ] 准备版本发布 P1 45m',
      '  - [ ] 检查 changelog',
      '  - [x] 已完成子项默认跳过',
      '  - 核对安装脚本',
      '- [x] 已完成的旧任务',
      '  - 旧子项也应被跳过',
      '- [ ] 联系设计同学',
    ].join('\n');

    const res = parseBatchImportText(md, { logicalToday: '2026-12-17', now: FIXED_NOW });
    expect(res.format).toBe('markdown');
    expect(res.skippedCompleted).toBe(1);
    expect(res.tasks).toHaveLength(2);
    expect(res.tasks[0].title).toBe('准备版本发布');
    expect(res.tasks[0].priority).toBe('P1');
    expect(res.tasks[0].estimatedMin).toBe(45);
    expect(res.tasks[0].subtasks).toEqual(['检查 changelog', '核对安装脚本']);
    expect(res.totalSubtasks).toBe(2);
    expect(res.tasks[1].title).toBe('联系设计同学');
  });

  it('includes completed items when includeCompleted is true', () => {
    const md = '- [x] 已完成任务\n- [ ] 待办任务';
    const res = parseBatchImportText(md, {
      logicalToday: '2026-12-17',
      now: FIXED_NOW,
      includeCompleted: true,
    });
    expect(res.skippedCompleted).toBe(0);
    expect(res.tasks).toHaveLength(2);
  });

  it('parses Microsoft To Do / Todoist style CSV with quoted commas and headers', () => {
    const csv = [
      'Title,Priority,Due Date,Status,Notes,Duration',
      '"Review Q4 roadmap, align milestones",High,2026-12-20,Not Started,"Check with team",45m',
      'Archive old list,Low,2026-12-18,Completed,"Already done",15m',
      '提交报销单,必做,2026/12/19,未完成,附电子发票,1h',
    ].join('\n');

    const res = parseBatchImportText(csv, { logicalToday: '2026-12-17', now: FIXED_NOW });
    expect(res.format).toBe('csv');
    expect(res.skippedCompleted).toBe(1);
    expect(res.tasks).toHaveLength(2);
    expect(res.tasks[0].title).toBe('Review Q4 roadmap, align milestones');
    expect(res.tasks[0].priority).toBe('P1');
    expect(res.tasks[0].scheduledDate).toBe('2026-12-20');
    expect(res.tasks[0].notes).toBe('Check with team');
    expect(res.tasks[0].estimatedMin).toBe(45);
    expect(res.tasks[1].title).toBe('提交报销单');
    expect(res.tasks[1].priority).toBe('P0');
    expect(res.tasks[1].scheduledDate).toBe('2026-12-19');
    expect(res.tasks[1].estimatedMin).toBe(60);
  });

  it('strips all checkbox/bullet variants consistently in both Markdown and CSV (#57)', () => {
    const raw = [
      '- [ ] 导入甲',
      '- [] 导入乙',
      '-[ ] 导入丙',
      '[ ] 导入丁',
      '☐ 导入戊 #工作',
    ].join('\n');
    const res = parseBatchImportText(raw, { logicalToday: '2026-12-17', now: FIXED_NOW });
    expect(res.tasks.map((t) => t.title)).toEqual(['导入甲', '导入乙', '导入丙', '导入丁', '导入戊']);
    expect(res.tasks[4].notes).toBe('#工作');

    const csv = ['Title,Priority', '"- [ ] 导入己",P1'].join('\n');
    const csvRes = parseBatchImportText(csv, { logicalToday: '2026-12-17', now: FIXED_NOW });
    expect(csvRes.tasks[0].title).toBe('导入己');
  });
});
