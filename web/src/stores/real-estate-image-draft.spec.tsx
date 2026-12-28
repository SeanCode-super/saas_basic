import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ReProjectFloorPlans } from "../../../packages/plugin-real-estate/src/web/projects/ReProjectFloorPlans";

const parse = vi.hoisted(() => vi.fn());
vi.mock("../../../packages/plugin-real-estate/src/web/projects/_projectsHelpers", () => ({
  extractErrorMessage: (error: Error) => error.message,
  useProjectsAuth: () => ({ hasPermission: () => true })
}));
vi.mock("../../../packages/plugin-real-estate/src/web/projects/ReFloorPlanAnnotator", () => ({
  ReFloorPlanAnnotator: () => null
}));
vi.mock("../../../packages/plugin-real-estate/src/web/projects/ReSalesPosterDialog", () => ({
  ReSalesPosterDialog: () => null
}));
vi.mock("../../../packages/plugin-real-estate/src/api/real-estate-commercial", () => ({
  aiParseFloorPlanImage: parse,
  listProjectFloorPlans: async () => []
}));

beforeEach(() => {
  parse.mockReset();
  vi.stubGlobal("URL", class extends URL {
    static createObjectURL() { return "blob:fixture"; }
    static revokeObjectURL() {}
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function choose(name: string) {
  const input = document.querySelector<HTMLInputElement>('input[type="file"]');
  if (!input) throw new Error("户型图文件输入缺失");
  fireEvent.change(input, { target: { files: [new File(["fixture"], name, { type: "image/png" })] } });
}

async function start() {
  let finish!: (value: { layoutCode: string; layoutName: string }) => void;
  parse.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
  const view = render(<ReProjectFloorPlans projectId={12} canEdit />);
  fireEvent.click(await screen.findByRole("button", { name: /新增户型/ }));
  await screen.findByPlaceholderText(/B1 \/ C2/);
  choose("previous.png");
  fireEvent.click(screen.getByRole("button", { name: /视觉识图/ }));
  await waitFor(() => expect(parse).toHaveBeenCalledTimes(1));
  return {
    view,
    resolve: () => act(async () => finish({ layoutCode: "A01", layoutName: "原图户型" }))
  };
}

it("changing the file discards the earlier extraction", async () => {
  const { resolve } = await start();
  choose("current.png");
  await resolve();
  expect(screen.queryByDisplayValue("A01")).toBeNull();
  expect(screen.queryByDisplayValue("原图户型")).toBeNull();
});

it("keeps manual input made during extraction and fills only untouched fields", async () => {
  const { resolve } = await start();
  fireEvent.change(screen.getByPlaceholderText(/B1 \/ C2/), { target: { value: "B03" } });
  await resolve();
  expect(screen.getByDisplayValue("B03")).toBeTruthy();
  expect(screen.getByDisplayValue("原图户型")).toBeTruthy();
});

it("switching projects cannot move an open draft or its pending response", async () => {
  const { view, resolve } = await start();
  view.rerender(<ReProjectFloorPlans projectId={17} canEdit />);
  await resolve();
  expect(screen.queryByPlaceholderText(/B1 \/ C2/)).toBeNull();
  fireEvent.click(await screen.findByRole("button", { name: /新增户型/ }));
  await screen.findByPlaceholderText(/B1 \/ C2/);
  expect(screen.queryByDisplayValue("原图户型")).toBeNull();
});
