import { useNavigate } from "react-router-dom";
import { ArrowLeft, Compass } from "lucide-react";
import { Button } from "@saas-basics/ui";

export default function NotFoundView() {
  const navigate = useNavigate();
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center text-center">
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-line bg-surface text-fg-muted">
        <Compass className="h-6 w-6" />
      </div>
      <h2 className="text-base font-semibold text-fg">页面不存在或暂无访问权限</h2>
      <p className="mt-1 text-xs text-fg-muted">请检查访问地址，或返回控制台首页继续工作。</p>
      <Button variant="primary" size="sm" className="mt-4" onClick={() => navigate("/dashboard", { replace: true })}>
        <ArrowLeft className="h-3.5 w-3.5" />
        返回控制台首页
      </Button>
    </div>
  );
}
