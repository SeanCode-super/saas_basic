import { afterEach, expect, it } from "vitest";
import { cleanup, render, screen, fireEvent } from "@testing-library/react";
import {
  consensus,
  funding,
  initialCash,
  shifts,
  similar,
  advisorTip,
  type Method
} from "../../../shared/real-estate/decision";
import { familyShareNotes } from "../../../shared/real-estate/share-feedback";
import { Funding, Commute } from "../../../packages/plugin-real-estate/src/web/selection/Funding";
import { topics, writeDraft } from "../../../packages/plugin-real-estate/src/web/acquisition/studio";
afterEach(cleanup);

it("uses expected net proceeds only when cash has arrived, including month ends", () => {
  const plan = {
    ...initialCash,
    expenses: "5",
    cash: "60",
    proceeds: "100",
    arrival: "2027-01-31",
    due: "2027-02-12",
    cap: "10000"
  };
  const loan = funding(5000000, plan)!;
  expect(loan.margin).toBeLessThan(0);
  expect(loan.scenarios.map((x) => x.remaining)).toEqual([50000, -950000, -50000, -950000]);
  expect(loan.scenarios[1].arrival).toBe("2027-04-30");
  expect(loan.scenarios[3].due).toBe("2027-01-28");
  expect(funding(5000000, { ...plan, due: "" })?.scenarios[0].remaining).toBe(-950000);
  expect(funding(5000000, { ...plan, cash: "" })?.scenarios[0].remaining).toBeUndefined();
  expect(funding(5000000, { ...plan, arrival: "2027-02-29" })).toBeUndefined();
  expect(funding(5000000, { ...plan, discount: "101" })).toBeUndefined();
});
it("never adds private, duplicate or unanswered votes to a family consensus", () => {
  const note = (scope: string, mine: boolean, choice: string) => ({
    scope,
    mine: String(mine),
    payload: JSON.stringify({
      note: "核实",
      priority: scope === "GROUP" ? "通勤" : "总价",
      visitAt: "2027-01-11T10:00:00",
      visitUnit: 21,
      revisit: true,
      reactions: { A: choice }
    })
  });
  const notes = familyShareNotes(
    JSON.stringify([
      note("GROUP", false, "FAVORITE"),
      note("GROUP", false, "EXCLUDE"),
      note("ADVISOR_ONLY", true, "FAVORITE"),
      note("SELF_ONLY", true, "EXCLUDE")
    ])
  );
  const group = consensus(notes, ["A", "B", "B"]);
  expect(group.priorities).toEqual(["通勤"]);
  expect(group.choices).toEqual([{ room: "A", yes: 1, no: 1, state: "意见分歧" }]);
  expect(notes.filter((n) => n.visitUnit)).toHaveLength(1);
  expect(consensus([notes[0], notes[0], { ...notes[1], reactions: {} }], ["A"]).choices[0].state).toBe("有人喜欢");
});
it("filters case observations by exact budget band and type of sale", () => {
  const m: Method = {
    band: 500,
    replacement: 0,
    clients: 4,
    step: "共同复看",
    obstacle: "预算",
    visits: 2,
    quotes: 1,
    signed: 1,
    lost: 1,
    revisited: 2
  };
  expect(
    similar([m, { ...m, band: 600 }, { ...m, replacement: 1 }, { ...m, obstacle: "其他" }], 500, false, "预算")
  ).toEqual([m]);
  expect(advisorTip({ ...m, ordered: 2, visited: 2, contacted: 3, quoted: 1 })).toContain("样本");
  expect(
    shifts({
      kind: "NEEDS",
      detail: "",
      happened: "",
      topic: "",
      id: 1,
      facts: JSON.stringify({ prior: { budget: 530, beds: 3 }, current: { budget: 500, beds: 3 } })
    })
  ).toEqual(["预算 530万 → 500万"]);
});
it("calculates weekly commuting from two real inputs and clears local cash data", () => {
  render(
    <>
      <Commute projects={[{ name: "楼盘甲" }]} />
      <Funding rooms={[{ name: "楼盘甲", price: 5000000 }]} open />
    </>
  );
  const fill = (label: string, v: string) => fireEvent.change(screen.getByLabelText(label), { target: { value: v } });
  fill("本人单程（分钟）", "30");
  fill("家人单程（分钟）", "42");
  expect(screen.getByText("每周合计 12 小时")).toBeTruthy();
  fill("可动用现金（万）", "80");
  expect(screen.getAllByText(/缺口/)).toHaveLength(4);
  fireEvent.click(screen.getByText("清空个人输入"));
  expect(screen.getAllByText(/现金待填/)).toHaveLength(4);
});
it("provides distinct scripts for each customer-led topic without customer fields", () => {
  const drafts = topics.slice(3).map((t) =>
    writeDraft(t.title, [
      {
        id: 1,
        version: 1,
        project: "甲",
        district: "北区",
        layout: "三居",
        price: 5000000,
        area: 100,
        direction: "南",
        label: "私有房号",
        verified: ""
      }
    ])
  );
  expect(new Set(drafts.map((d) => d.title)).size).toEqual(8);
  expect(drafts.every((d) => !JSON.stringify(d).includes("私有房号"))).toBe(true);
});
