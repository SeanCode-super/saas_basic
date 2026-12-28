import { familyShareNotes } from "../../../shared/real-estate/share-feedback";
import { describe, expect, it } from 'vitest';
import { signalLines, type FeedbackSignal } from '../../../shared/real-estate/feedback-signal';

function createSignal(overrides: Partial<FeedbackSignal> = {}): FeedbackSignal {
  return {
    receivedAt: '2026-06-08T15:20:00',
    revisit: false,
    favorites: [],
    excluded: [],
    conflicts: [],
    hasNote: false,
    revisitRooms: [],
    ...overrides,
  };
}

describe('signalLines', () => {
  describe('空值与无有效反馈', () => {
    it('signal 为 undefined 或 null 时返回空数组', () => {
      expect(signalLines()).toEqual([]);
      expect(signalLines(undefined)).toEqual([]);
      expect(signalLines(null)).toEqual([]);
    });

    it('仅有时间而无任何待处理反馈时不展示', () => {
      expect(signalLines(createSignal())).toEqual([]);
    });

    it('各房源数组仅含空白字符串且无复看和留言时不展示', () => {
      expect(
        signalLines(
          createSignal({
            favorites: ['', '   ', '\t\u3000'],
            excluded: ['\n', '  '],
            conflicts: [''],
            revisitRooms: ['春江里 301'],
          }),
        ),
      ).toEqual([]);
    });

    it('revisit 为 false 时忽略 revisitRooms，无其他反馈不展示', () => {
      expect(
        signalLines(
          createSignal({
            revisit: false,
            revisitRooms: ['春江里 301', '云栖府 1202'],
          }),
        ),
      ).toEqual([]);
    });
  });

  describe('首行与分类行展示', () => {
    it('按示例格式展示时间、想复看房源与有留言', () => {
      const result = signalLines(
        createSignal({
          receivedAt: '2026-06-08T15:20:00',
          revisit: true,
          revisitRooms: ['春江里 301'],
          hasNote: true,
        }),
      );

      expect(result).toEqual(['06-08 15:20 收到反馈 · 想复看 春江里 301 · 有留言']);
    });

    it('revisit 为 true 但未指定复看房源时仅显示想复看', () => {
      const result = signalLines(
        createSignal({
          revisit: true,
          revisitRooms: ['', '   '],
          hasNote: false,
        }),
      );

      expect(result).toEqual(['06-08 15:20 收到反馈 · 想复看']);
    });

    it('仅有留言时仅展示首行', () => {
      const result = signalLines(
        createSignal({
          hasNote: true,
        }),
      );

      expect(result).toEqual(['06-08 15:20 收到反馈 · 有留言']);
    });

    it('按意见不一、收藏、暂不考虑的顺序展示各分类行', () => {
      const result = signalLines(
        createSignal({
          revisit: true,
          revisitRooms: ['春江里 301'],
          hasNote: true,
          conflicts: ['云栖府 801'],
          favorites: ['春江里 301', '锦悦湾 502'],
          excluded: ['观澜苑 1103'],
        }),
      );

      expect(result).toEqual([
        '06-08 15:20 收到反馈 · 想复看 春江里 301 · 有留言',
        '意见不一：云栖府 801',
        '收藏：春江里 301、锦悦湾 502',
        '暂不考虑：观澜苑 1103',
      ]);
    });

    it('无复看且无留言但有房源分类时正常展示首行与分类行', () => {
      const result = signalLines(
        createSignal({
          favorites: ['春江里 301'],
          excluded: ['观澜苑 1103'],
        }),
      );

      expect(result).toEqual([
        '06-08 15:20 收到反馈',
        '收藏：春江里 301',
        '暂不考虑：观澜苑 1103',
      ]);
    });
  });

  describe('冲突排重、去空去重与两套加余数', () => {
    it('冲突房源不重复显示为收藏或暂不考虑，并兼容空格归一化', () => {
      const result = signalLines(
        createSignal({
          conflicts: [' 春江里  301 '],
          favorites: ['春江里 301', '锦悦湾 502'],
          excluded: ['春江里\u3000301', '观澜苑 1103'],
        }),
      );

      expect(result).toEqual([
        '06-08 15:20 收到反馈',
        '意见不一：春江里 301',
        '收藏：锦悦湾 502',
        '暂不考虑：观澜苑 1103',
      ]);
    });

    it('剔除冲突房源后若收藏或暂不考虑为空则省略对应行', () => {
      const result = signalLines(
        createSignal({
          conflicts: ['春江里 301', '云栖府 801'],
          favorites: ['春江里 301'],
          excluded: ['云栖府 801'],
        }),
      );

      expect(result).toEqual([
        '06-08 15:20 收到反馈',
        '意见不一：春江里 301、云栖府 801',
      ]);
    });

    it('先剔除冲突再去重，再执行最多两套加余数截断', () => {
      const result = signalLines(
        createSignal({
          conflicts: ['春江里 301'],
          favorites: ['春江里 301', '锦悦湾 502', '锦悦湾  502', '', '云栖府 801'],
        }),
      );

      expect(result).toEqual([
        '06-08 15:20 收到反馈',
        '意见不一：春江里 301',
        '收藏：锦悦湾 502、云栖府 801',
      ]);
    });

    it('冲突房源仍可出现在复看列表中', () => {
      const result = signalLines(
        createSignal({
          revisit: true,
          revisitRooms: ['春江里 301'],
          conflicts: ['春江里 301'],
          favorites: ['春江里 301'],
        }),
      );

      expect(result).toEqual([
        '06-08 15:20 收到反馈 · 想复看 春江里 301',
        '意见不一：春江里 301',
      ]);
    });

    it('各类房源超过两套时显示前两套加余数，且保持首次出现顺序', () => {
      const result = signalLines(
        createSignal({
          revisit: true,
          revisitRooms: [' 春江里 301 ', '', '云栖府 801', '春江里  301', '锦悦湾 502'],
          conflicts: ['A区 101', 'A区 102', 'A区 103', 'A区 104'],
          favorites: ['B区 201', 'B区 202', 'B区 203', 'B区 204', 'B区 205'],
          excluded: ['C区 301', 'C区 302', 'C区 303'],
        }),
      );

      expect(result).toEqual([
        '06-08 15:20 收到反馈 · 想复看 春江里 301、云栖府 801 及另1套',
        '意见不一：A区 101、A区 102 及另2套',
        '收藏：B区 201、B区 202 及另3套',
        '暂不考虑：C区 301、C区 302 及另1套',
      ]);
    });
  });

  describe('服务端本地时间边界', () => {
    it('直接按服务端本地时间解析，不受运行环境时区偏移影响', () => {
      expect(
        signalLines(
          createSignal({
            receivedAt: '2026-01-01T00:00:00',
            hasNote: true,
          }),
        ),
      ).toEqual(['01-01 00:00 收到反馈 · 有留言']);

      expect(
        signalLines(
          createSignal({
            receivedAt: '2026-12-31T23:59:59',
            hasNote: true,
          }),
        ),
      ).toEqual(['12-31 23:59 收到反馈 · 有留言']);
    });

    it('支持合法闰年日期并兼容时间首尾空白', () => {
      expect(
        signalLines(
          createSignal({
            receivedAt: ' 2024-02-29T08:05:30 ',
            hasNote: true,
          }),
        ),
      ).toEqual(['02-29 08:05 收到反馈 · 有留言']);

      expect(
        signalLines(
          createSignal({
            receivedAt: '2000-02-29T00:00:00',
            hasNote: true,
          }),
        ),
      ).toEqual(['02-29 00:00 收到反馈 · 有留言']);
    });

    it.each([
      '',
      '   ',
      '2026-06-08',
      '2026-06-08T15:20',
      '2026-06-08T15:20:00Z',
      '2026-06-08T15:20:00+08:00',
      '2026-02-29T08:05:00',
      '1900-02-29T08:05:00',
      '2026-04-31T10:00:00',
      '2026-13-01T10:00:00',
      '2026-06-08T24:00:00',
      '2026-06-08T15:60:00',
      '2026-06-08T15:20:60',
      'invalid-time',
    ])('时间格式非法 (%s) 时省略时间前缀且不透传原始字符串', (badTime) => {
      const result = signalLines(
        createSignal({
          receivedAt: badTime,
          revisit: true,
          revisitRooms: ['春江里 301'],
        }),
      );

      expect(result).toEqual(['收到反馈 · 想复看 春江里 301']);
    });
  });

  describe('隐私隔离与输入不可变', () => {
    it('不透传留言正文或其他附带字段，不输出对客话术', () => {
      const extraPayload = {
        ...createSignal({
          revisit: true,
          revisitRooms: ['春江里 301'],
          hasNote: true,
          favorites: ['锦悦湾 502'],
        }),
        note: '预算最多420万，希望周六上午看采光',
        noteText: '不要让业主知道底价',
        customerName: '张女士',
        phone: '13800138000',
        advisorId: 'adv-99',
      } as FeedbackSignal;

      const result = signalLines(extraPayload);
      const joined = result.join('\n');

      expect(result).toEqual([
        '06-08 15:20 收到反馈 · 想复看 春江里 301 · 有留言',
        '收藏：锦悦湾 502',
      ]);
      expect(joined).not.toContain('420万');
      expect(joined).not.toContain('底价');
      expect(joined).not.toContain('张女士');
      expect(joined).not.toContain('13800138000');
      expect(joined).not.toContain('adv-99');
    });

    it('不修改入参对象及其数组', () => {
      const signal = createSignal({
        revisit: true,
        revisitRooms: [' 春江里 301 ', ''],
        conflicts: ['云栖府 801'],
        favorites: ['云栖府 801', '锦悦湾 502'],
        excluded: ['观澜苑 1103', '观澜苑 1103'],
      });
      const snapshot = JSON.parse(JSON.stringify(signal)) as FeedbackSignal;

      signalLines(signal);

      expect(signal).toEqual(snapshot);
    });
  });
});

it("单独提交复看也能恢复，仅自己可见时不产生邀约", () => {
  const entry = { payload: JSON.stringify({ revisit: true }), mine: "true" };
  expect(familyShareNotes(JSON.stringify([{ ...entry, scope: "ADVISOR_ONLY" }]))[0].revisit).toBe(true);
  expect(familyShareNotes(JSON.stringify([{ ...entry, scope: "SELF_ONLY" }]))).toEqual([]);
});
