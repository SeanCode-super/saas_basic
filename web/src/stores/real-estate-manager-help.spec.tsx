import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import { Advisor } from "../../../packages/plugin-real-estate/src/web/selection/Advisor";
import { Practice, type ManagerHelp } from "../../../packages/plugin-real-estate/src/web/selection/Practice";

afterEach(cleanup);

const disabled = { request: false, resolve: false };
const owned = { request: true, resolve: false };
const managed = { request: false, resolve: true };

function props(managerHelp?: ManagerHelp, canResolve = 1) {
  // Include stale privileged rows even when entitlement is absent. Rendering must still deny them.
  const desk = {
    managerHelp,
    stage: "NEW",
    timeline: [],
    inbox: [],
    visits: [],
    quotes: [],
    commitments: [],
    rounds: [
      { id: 1, kind: "HELP", topic: "陪访", detail: "受限的求助记录" },
      { id: 2, kind: "RESOLVE", parent: 1, detail: "受限的经理答复" },
      { id: 3, kind: "REVIEW", topic: "预算", facts: JSON.stringify({ step: "经理陪谈" }), detail: "受限的复盘" }
    ]
  };
  const practice = {
    managerHelp,
    team: true,
    help: [{ id: 1, opportunity: 11, title: "受限的经理待办", detail: "留档", canResolve }],
    methods: [{ step: "经理陪谈", obstacle: "预算", band: 500, replacement: 0 }],
    pipeline: [],
    losses: [],
    advisors: [],
    content: []
  };
  return {
    a: {
      opp: 11,
      canSave: true,
      call: vi.fn(async (url: string) => (url.endsWith("/practice") ? practice : desk))
    },
    catalog: { editable: true, questions: [] },
    needs: { budget: 500 },
    items: [{ r: { id: 1, label: "101", price: 5000000 }, p: { name: "甲" }, pending: [], risks: [] }],
    jump: vi.fn()
  } as unknown as ComponentProps<typeof Advisor>;
}

it.each([undefined, disabled])("omits privileged tabs, negotiation and review actions with %j", async (capability) => {
  const { container } = render(<Advisor {...props(capability)} />);
  fireEvent.click(await screen.findByText("谈判与竞品"));
  expect(screen.getByText("记录本轮谈判")).toBeTruthy();
  expect(container.textContent).not.toMatch(/经理协助|申请协助|受限/);
  fireEvent.click(screen.getByText("案例复盘"));
  await screen.findByText("负责人记录复盘");
  expect(container.textContent).not.toMatch(/经理陪谈|受限/);
});

it("allows the authorized owner to request help and drops stale events on a scope change", async () => {
  const view = render(<Advisor {...props(owned)} />);
  fireEvent.click(await screen.findByText("谈判与竞品"));
  fireEvent.click(screen.getByText("申请协助"));
  expect(screen.getByText("提交协助申请")).toBeTruthy();
  expect(screen.getByText(/受限的经理答复/)).toBeTruthy();
  view.rerender(<Advisor {...props(disabled)} />);
  expect(view.container.textContent).not.toMatch(/经理协助|申请协助|受限/);
  await screen.findByText("跟进依据");
  expect(screen.getByText("已约事项")).toBeTruthy();
  expect(view.container.textContent).not.toMatch(/经理协助|申请协助|受限/);
});

it("separates the manager's reply scope from the owner's request scope", async () => {
  const { container } = render(<Advisor {...props(managed)} />);
  fireEvent.click(await screen.findByText("经理协助"));
  expect(container.textContent).toContain("受限的求助记录");
  expect(container.textContent).not.toContain("提交协助申请");
  fireEvent.click(screen.getByText("谈判与竞品"));
  expect(container.textContent).not.toContain("申请协助");
});

it("never infers resolution rights from a team label", async () => {
  const view = render(<Practice a={props(managed).a} />);
  await screen.findByText("回复顾问");
  expect(view.container.textContent).toContain("受限的经理待办");
  view.rerender(<Practice a={props({ request: true, resolve: true }, 0).a} />);
  await screen.findByText("协助待办 1");
  expect(screen.queryByText("回复顾问")).toBeNull();
  view.rerender(<Practice a={props(owned).a} />);
  await screen.findByText("协助待办 1");
  expect(screen.queryByText("回复顾问")).toBeNull();
  view.rerender(<Practice a={props(disabled).a} />);
  await screen.findByText("刷新经营数据");
  expect(view.container.textContent).not.toMatch(/经理陪谈|受限|协助待办|回复顾问/);
});
