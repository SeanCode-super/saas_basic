import { strategy, weeklyMinutes, coaching } from "../../../shared/real-estate/selection-advice";
import { cleanup, render, screen, fireEvent } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import {
  alternatives,
  emptyNeeds,
  evaluate,
  parseNeeds,
  variations,
  type Project,
  type Room
} from "../../../shared/real-estate/selection";
import type { Itinerary } from "../../../shared/real-estate/tour-route";
import { Chooser } from "../../../packages/plugin-real-estate/src/web/selection/Chooser";
import { familyShareNotes, hasOwnActivity } from "../../../shared/real-estate/share-feedback";
afterEach(() => cleanup());
function room(id: number, price: number, area: number): Room {
  return {
    id,
    price: price * 10000,
    area,
    label: "A" + id,
    layout: "3室2厅1卫",
    building: "1#",
    floor: 6,
    facing: "东南",
    verified: "2026-12-20",
    block: "",
    likes: 0,
    excludes: 0,
    hits: []
  };
}
const project = (id: number, rooms: Room[]): Project => ({
  id,
  code: String(id),
  name: "项目" + id,
  city: "北京市",
  district: "海淀区",
  point: { lng: 116, lat: 40 },
  delivery: "",
  towers: [],
  pois: [],
  rooms
});
const ps = [
  project(1, [room(10, 400, 78), room(11, 410, 84), room(12, 450, 87)]),
  project(2, [room(20, 500, 96)]),
  project(3, [room(30, 600, 125)])
];
const n = { ...emptyNeeds(), budget: 600 };
it("extracts Chinese amounts and two destinations into a review draft without changing the original", () => {
  const draft = parseNeeds(
    "北京海淀区，首付一百万，预算五百万，三居，至少九十平，夫妻分别在国贸和望京上班，不要低楼层，喜欢安静",
    n,
    ps
  );
  expect(draft.needs).toMatchObject({ budget: 500, area: 90, beds: 3, city: "北京市", district: "海淀区", floor: 0 });
  expect(draft.needs.weights.quiet).toBe(5);
  expect(draft.destinations).toEqual(["国贸", "望京"]);
  expect(draft.questions.length).toBeGreaterThan(0);
  expect(n.budget).toBe(600);
  expect(n.weights.quiet).toBe(1);
});
it("does not turn a down payment or an excluded area into a mandatory match", () => {
  expect(parseNeeds("首付100万，不考虑海淀区", emptyNeeds(), ps).needs).toMatchObject({ district: "", budget: 0 });
});
it("shows three real developments and no padded duplicate plan", () => {
  const plans = alternatives(evaluate(ps, n, {}));
  expect(plans.map((x) => x.row.p.id).sort()).toEqual([1, 2, 3]);
  expect(plans[0].row.r.id).toBe(evaluate(ps, n, {})[0].r.id);
  expect(alternatives(evaluate(ps.slice(0, 1), n, {}))).toHaveLength(1);
});
it("keeps the family favorite ahead of the cheapest unit in the same development", () => {
  const north = (id: number, price: number, area: number) => ({ ...room(id, price, area), facing: "北" });
  const needs = { ...emptyNeeds(), budget: 800, beds: 3 };
  needs.weights.family = 5;
  const rows = evaluate(
    [
      project(1, [north(1, 500, 80), { ...room(2, 550, 115), facing: "南", likes: 2 }]),
      project(2, [north(3, 780, 145)]),
      project(3, [north(4, 730, 98)])
    ],
    needs,
    {}
  );
  expect(rows.map((x) => x.score)).toEqual([90, 73, 49, 43]);
  expect(alternatives(rows).map((x) => x.row.r.id)).toEqual([2, 3, 4]);
  expect(alternatives(rows.slice(0, 2))).toHaveLength(1);
});
it("uses the longer of two commutes and keeps an unmeasured route pending", () => {
  const leg = (min: number) => ({ seconds: min * 60 }) as Itinerary;
  const result = evaluate(
    ps,
    { ...n, minutes: 40 },
    {},
    { 1: [leg(12), leg(41)], 2: [leg(20), undefined], 3: [leg(40), leg(28)] },
    2
  );
  expect(result[0].p.id).toBe(3);
  expect(result.find((x) => x.p.id === 2)?.pending).toContain("通勤时间");
  expect(result.find((x) => x.p.id === 1)?.blocks).toContain("通勤");
});
it("keeps unknown delivery and lack of points distinct from evidence", () => {
  const row = evaluate(ps, { ...n, delivery: "2028-09-01" }, {}).at(0)!;
  expect(row.pending).toContain("交付日期");
  expect(row.risks).toContain("周边资料待补");
  expect(row.metro).toBeUndefined();
  expect(row.evidence.join("")).not.toContain("地铁");
});
it("cannot relax a Customer rejection, legal ceiling or on-site pass", () => {
  const p = project(1, [{ ...room(1, 100, 70), block: "家庭意见分歧" }, room(2, 100, 87), room(3, 150, 90)]);
  const result = evaluate([p], { ...n, budget: 120 }, { 2: { state: "PASS", text: "临街" } });
  expect(alternatives(result)).toHaveLength(0);
  expect(variations([p], { ...n, budget: 120 }, { 2: { state: "PASS", text: "" } }, {}, 0, 1200000)).toHaveLength(0);
});
it("calculates a real one-condition escape including the nearest viable price", () => {
  const changes = variations(ps, { ...n, budget: 250 }, {}, {}, 0);
  expect(changes.find((x) => x.patch.budget === 400)?.added.map((x) => x.r.id)).toEqual([10]);
});
it("shows only available work choices and carries no customer details in the deep link", async () => {
  const load = vi.fn().mockResolvedValue([
    {
      token: "demo",
      room: { project: "乙盘", key: "C", layout: "三居", price: 3200000, area: 95, district: "朝阳区" }
    }
  ]);
  render(<Chooser load={load} />);
  const link = await screen.findByRole("link", { name: /查看方案/ });
  expect(link.getAttribute("href")).toMatch(/\/public\/re-studio\/demo\?pick=C$/);
  fireEvent.change(screen.getByLabelText("一句话说需求"), { target: { value: "预算280万" } });
  fireEvent.click(screen.getByText("提取条件"));
  expect(screen.queryByRole("link")).toBeNull();
  expect(load).toHaveBeenCalledOnce();
});
it("keeps an explicit family priority when there is no vote or note yet", () => {
  expect(
    familyShareNotes(JSON.stringify([{ scope: "GROUP", payload: JSON.stringify({ priority: "通勤" }) }]))[0].priority
  ).toBe("通勤");
});

it("separates family travel days and never treats an unknown leg as zero", () => {
  expect(weeklyMinutes([{ seconds: 1200 }, { seconds: 600 }, undefined], [5, 5, 0])).toBe(300);
  expect(weeklyMinutes([{ seconds: 1200 }, { seconds: 600 }, undefined], [0, 0, 1])).toBeUndefined();
  expect(weeklyMinutes([], [])).toBeUndefined();
  expect(weeklyMinutes([{ seconds: 3600 }, undefined], [1, 0])).toBe(120);
});
it("turns voluntary activity into a question without changing scores or inventing a buyer commitment", () => {
  const all = evaluate(ps, n, {});
  const rows = alternatives(all).map((x) => x.row);
  const before = rows.map((r) => r.score);
  const result = strategy(
    rows,
    all,
    n,
    {
      projects: ps,
      more: false,
      editable: true,
      evidence: [],
      questions: [],
      family: {
        members: 1,
        partial: false,
        priorities: ["总价"],
        signals: [
          {
            unitId: 10,
            opens: 0,
            seconds: 0,
            room: "A10",
            calculations: 2,
            note: "",
            revisit: false,
            receivedAt: "2026-12-27"
          }
        ]
      }
    },
    {}
  );
  expect(result.question).toContain("月供");
  expect(result.talk).not.toMatch(/试算了|有意向|想复看/);
  expect(rows.map((r) => r.score)).toEqual(before);
  expect(result.next).toContain("月供上限");
});
it("prioritizes confirmed matches and never puts a blocked family choice back into a pitch", () => {
  const data = [
    project(1, [{ ...room(10, 400, 78), likes: 2, excludes: 1, block: "家庭意见分歧" }]),
    project(2, [room(20, 550, 95)]),
    { ...project(3, [room(30, 600, 90)]), delivery: "2027-06-01" }
  ];
  const needs = { ...n, delivery: "2028-01-01" };
  const all = evaluate(data, needs, {});
  const rows = alternatives(all).map((x) => x.row);
  expect(rows.map((x) => x.r.id)).toEqual([30, 20]);
  const result = strategy(
    rows,
    all,
    needs,
    {
      projects: data,
      more: false,
      editable: true,
      evidence: [],
      questions: [],
      family: { members: 3, partial: false, priorities: [] }
    },
    {}
  );
  expect(result.next).toContain("分歧");
  expect(result.talk).not.toContain("A10");
  expect(result.priceAlternative).toBeUndefined();
});
it("does not let commission or tiny samples drive project coaching", () => {
  const record = {
    dimension: "project",
    name: "P",
    customers: 3,
    presented: 4,
    visits: 4,
    quotes: 0,
    orders: 0,
    signed: 0,
    passed: 3,
    inactive: 0,
    daysToSign: null
  };
  expect(coaching(record)).toContain("不足 5");
  expect(coaching({ ...record, presented: 6, commission: 0 })).toBe(
    coaching({ ...record, presented: 6, commission: 1e7 })
  );
  expect(coaching({ ...record, presented: 6 })).toContain("放弃");
});

it("allows an activity-only guest to withdraw their own submission", () => {
  const entry = {
    mine: "true",
    scope: "ADVISOR_ONLY",
    payload: JSON.stringify({ shareActivity: true, interest: { 12: { calculations: 2 } } })
  };
  expect(hasOwnActivity(JSON.stringify([entry]))).toBe(true);
  expect(hasOwnActivity(JSON.stringify([{ ...entry, mine: "false" }]))).toBe(false);
  expect(hasOwnActivity(JSON.stringify([{ ...entry, payload: "{}" }]))).toBe(false);
  expect(hasOwnActivity("bad")).toBe(false);
});

it("compares unknown and measured subway distance on the same denominator, excluding blocked evidence", () => {
  const unknown = project(1, [room(41, 500, 100)]);
  const actual = project(2, [room(42, 500, 100)]);
  actual.pois = [{ name: "A站", type: "SUBWAY", meters: 300, point: actual.point, adverse: false }];
  const wants = { ...n, weights: { ...n.weights, metro: 5 } };
  const scored = evaluate([unknown, actual], wants, {});
  expect(scored.map((x) => [x.r.id, x.score])).toEqual([
    [42, 94],
    [41, 58]
  ]);
  expect(scored[1].evidence).toContain("地铁 待核（暂不加分）");
  const blocked = evaluate([unknown, actual], wants, { 42: { state: "PASS", text: "" } });
  expect(blocked[0].score).toEqual(100);
  expect(blocked[0].evidence.join("")).not.toContain("地铁");
});
