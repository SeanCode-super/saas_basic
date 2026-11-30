import { ElMessage } from "element-plus";
import { downloadFileObject, fileObjectDownloadPath, type FileObjectRow } from "@/api/modules/file";

export function fileObjectLink(row: FileObjectRow): string {
  return (import.meta.env.VITE_API_BASE_URL || "/api").replace(/\/+$/, "") + fileObjectDownloadPath(row.objectKey);
}

export async function copyFileObjectLink(row: FileObjectRow): Promise<void> {
  try {
    const url = new URL(fileObjectLink(row), window.location.origin);
    await navigator.clipboard.writeText(url.href);
    ElMessage.success("已复制文件接口地址");
  } catch {
    ElMessage.error("未能复制文件地址，请检查浏览器的剪贴板权限");
  }
}

export async function handleFileObjectDownload(row: FileObjectRow): Promise<void> {
  try {
    await downloadFileObject(row);
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : "文件下载失败，请稍后重试");
  }
}
