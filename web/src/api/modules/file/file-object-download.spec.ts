import { afterEach, describe, expect, it, vi } from "vitest";
import { http } from "@/api/http";
import { triggerBlobDownload } from "@/api/modules/export/service";
import { downloadFileObject, fileObjectDownloadPath, resolveAuthorizedFileUrl } from "./service";

vi.mock("@/api/http", () => ({ http: { get: vi.fn() } }));
vi.mock("@/api/modules/export/service", () => ({ triggerBlobDownload: vi.fn() }));

afterEach(() => { vi.clearAllMocks(); vi.unstubAllGlobals(); });

describe("文件中心的已登记文件", () => {
  const file = { objectKey: "tenant-1/报表/[日报] A+%20.xlsx", fileName: "[日报] A+%20.xlsx" };

  it("保留原文件名，按原始路径片段编码一次并下载服务端返回的字节", async () => {
    const bytes = new Blob(["original bytes"]);
    vi.mocked(http.get).mockResolvedValue({ data: bytes });
    await downloadFileObject(file);
    expect(http.get).toHaveBeenCalledWith("/file/raw-download/tenant-1/%E6%8A%A5%E8%A1%A8/%5B%E6%97%A5%E6%8A%A5%5D%20A%2B%2520.xlsx", { responseType: "blob" });
    expect(triggerBlobDownload).toHaveBeenCalledWith(bytes, file.fileName);
  });

  it.each([[404, "找不到原件"], [403, "没有权限"], [503, "存储服务"]])("用实际 HTTP %i 说明下载失败，并保留当前页", async (status, message) => {
    vi.mocked(http.get).mockRejectedValue({ isAxiosError: true, response: { status } });
    await expect(downloadFileObject(file)).rejects.toThrow(String(message));
    expect(triggerBlobDownload).not.toHaveBeenCalled();
  });

  it("受限文件服从原业务单据用途校验", async () => {
    const data = new Blob([JSON.stringify({code: "FILE_BUSINESS_ACCESS_REQUIRED"})], {type: "application/json"});
    vi.mocked(http.get).mockRejectedValue({ isAxiosError: true, response: { status: 400, data } });
    await expect(downloadFileObject(file)).rejects.toThrow("原业务单据");
    expect(triggerBlobDownload).not.toHaveBeenCalled();
  });

  it("只向平台的本地文件路由附加图片读取凭证", () => {
    vi.stubGlobal("window", { location: { origin: "https://console.example.org" } });
    const resource = "/api" + fileObjectDownloadPath(file.objectKey);
    expect(resolveAuthorizedFileUrl(resource, "test token")).toBe(resource + "?token=test+token");
    const external = "https://files.example.org" + resource;
    expect(resolveAuthorizedFileUrl(external, "test token")).toBe(external);
    expect(resolveAuthorizedFileUrl("https://files.example.org/a.jpg", "test token")).toBe("https://files.example.org/a.jpg");
  });

  it.each(["https://storage.example/a", "/outside", "a/../b", "bad\\name"])("拒绝无效的文件登记路径 %s", async objectKey => {
    await expect(downloadFileObject({ ...file, objectKey })).rejects.toThrow("登记路径无效");
    expect(http.get).not.toHaveBeenCalled();
  });
});
