import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { extractApiErrorMessage } from "@saas-basics/core-sdk";
import { Button, ControlSurface, EmptyState, Input, StatusBadge, SurfaceCard, Textarea } from "@saas-basics/ui";
import {
  getPublicFloorPlan,
  submitPublicFloorPlanInquiry,
  submitPublicReShareFeedback,
  viewPublicReShare
} from "../api";

export function PublicShareView() {
  const { token = "" } = useParams<{ token: string }>();
  const [phoneLast4, setPhoneLast4] = useState("");
  const [feedback, setFeedback] = useState("");

  const viewMut = useMutation({
    mutationFn: () => viewPublicReShare(token, phoneLast4.trim()),
    onError: (e) => toast.error(extractApiErrorMessage(e, "手机尾号验证未通过"))
  });

  const fbMut = useMutation({
    mutationFn: () =>
      submitPublicReShareFeedback(token, {
        phoneLast4: phoneLast4.trim(),
        feedbackScope: "INTERESTED",
        memberFeedbackJson: JSON.stringify({ note: feedback.trim() })
      }),
    onSuccess: () => {
      toast.success("已反馈给您的专属置业顾问");
      setFeedback("");
    }
  });

  return (
    <div className="min-h-screen bg-canvas p-6 flex items-center justify-center">
      <SurfaceCard className="w-full max-w-xl flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <h1 className="text-base font-bold text-fg">家庭专属选房方案</h1>
          <StatusBadge tone="primary">加密分享</StatusBadge>
        </div>
        {!viewMut.data ? (
          <div className="flex gap-2">
            <Input value={phoneLast4} onChange={(e) => setPhoneLast4(e.target.value)} placeholder="请输入预留手机号后 4 位解锁" />
            <Button variant="primary" size="md" loading={viewMut.isPending} onClick={() => viewMut.mutate()}>
              验证查看
            </Button>
          </div>
        ) : (
          <div className="flex flex-col gap-3 text-xs">
            <div className="font-semibold text-fg">{viewMut.data.watermarkText || "精选推荐房源方案"} ({viewMut.data.units?.length ?? 0} 套)</div>
            <Textarea rows={3} value={feedback} onChange={(e) => setFeedback(e.target.value)} placeholder="输入您的看房意向或补充需求..." />
            <Button variant="primary" size="sm" loading={fbMut.isPending} onClick={() => fbMut.mutate()}>
              提交看房反馈
            </Button>
          </div>
        )}
      </SurfaceCard>
    </div>
  );
}

export function PublicFloorPlanView() {
  const { token = "" } = useParams<{ token: string }>();
  const id = Number(token) || 0;
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");

  const fpQ = useQuery({
    queryKey: ["re", "public-fp", id],
    queryFn: () => getPublicFloorPlan(id),
    enabled: id > 0
  });

  const inqMut = useMutation({
    mutationFn: () => submitPublicFloorPlanInquiry(id, { customerName: name, mobile: phone, remark: "咨询该户型实时报价与房源" }),
    onSuccess: () => toast.success("预约咨询已提交，置业顾问将尽快联系您"),
    onError: (e) => toast.error(extractApiErrorMessage(e, "提交预约失败"))
  });

  return (
    <div className="min-h-screen bg-canvas p-6 flex items-center justify-center">
      <SurfaceCard className="w-full max-w-xl flex flex-col gap-4">
        {fpQ.data ? (
          <>
            <div className="flex items-center justify-between">
              <h1 className="text-base font-bold text-fg">{fpQ.data.projectName} · {fpQ.data.layoutName}</h1>
              <StatusBadge tone="success">{fpQ.data.roomStructure}</StatusBadge>
            </div>
            {fpQ.data.imageUrl && <img src={fpQ.data.imageUrl} alt={fpQ.data.layoutName} className="max-h-72 w-full rounded-xl object-contain bg-white p-2" />}
            <div className="grid grid-cols-2 gap-2">
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="您的称呼" />
              <Input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="联系电话" />
            </div>
            <Button variant="primary" loading={inqMut.isPending} onClick={() => inqMut.mutate()}>预约看房与底价测算</Button>
          </>
        ) : (
          <EmptyState title="户型鉴赏卡片" description="未找到对应的公开户型信息" />
        )}
      </SurfaceCard>
    </div>
  );
}

export function ReWecomSidebarView() {
  return (
    <div className="min-h-screen bg-canvas p-3">
      <SurfaceCard className="flex flex-col gap-2 text-xs">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-fg">企业微信侧边栏 · 客户智能画像</span>
          <StatusBadge tone="success" dot>已连接</StatusBadge>
        </div>
        <p className="text-fg-secondary">在企微会话中自动同步客户购房档案、实时房源报价与 AI 高转化回复建议。</p>
      </SurfaceCard>
    </div>
  );
}

export function RealEstateAccessIssue() {
  const navigate = useNavigate();
  return (
    <ControlSurface title="房产工作台访问校验">
      <SurfaceCard className="flex flex-col items-center gap-3 py-10">
        <EmptyState title="当前空间暂未开通或缺少对应岗位权限" description="请联系企业管理员在「应用设置与数据治理」中分配房产岗位角色" />
        <Button variant="primary" size="sm" onClick={() => navigate("/dashboard")}>
          返回控制台首页
        </Button>
      </SurfaceCard>
    </ControlSurface>
  );
}
