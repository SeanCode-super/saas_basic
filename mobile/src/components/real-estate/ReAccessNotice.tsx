import { useState } from "react";
import { Button, Input, Text, View } from "@tarojs/components";
import Taro from "@tarojs/taro";
import { estateAccessMessages, type EstateAccessIssue } from "../../../../shared/real-estate/workspace-access";
import { getMobileTenantCode } from "@/services/request";
import { estateLoginUrl, estatePageUrl, estateReturnPath } from "@/utils/re-page-link";
import "./home-components.scss";

export interface ReAccessNoticeProps {
  state: "checking" | EstateAccessIssue;
  onRetry?: () => void;
}

export function ReAccessNotice({ state, onRetry }: ReAccessNoticeProps) {
  const message = state === "checking" ? null : estateAccessMessages[state];
  const [changingSpace, setChangingSpace] = useState(false);
  const [company, setCompany] = useState("");
  const [companyError, setCompanyError] = useState("");

  const switchCompany = () => {
    const code = company.trim();
    if (!/^[a-z0-9][a-z0-9_-]*$/i.test(code) || code === getMobileTenantCode()) {
      setCompanyError("请填写另一个企业的编号。");
      return;
    }
    const pages = Taro.getCurrentPages();
    const current = pages[pages.length - 1] as any;
    const target =
      estateReturnPath(current?.$taroPath) ||
      estatePageUrl(String(current?.route || "").split("/").pop() || "", current?.options);
    void Taro.reLaunch({ url: estateLoginUrl(target, code) });
  };

  const goHome = () => {
    void Taro.reLaunch({ url: "/pages/index/index" });
  };

  return (
    <View className="estate-page access-notice">
      {message ? (
        <>
          <Text className="heading">{message.title}</Text>
          <Text>{message.detail}</Text>
          <Button type="primary" onClick={() => onRetry?.()}>
            重新打开
          </Button>
          {(state === "subscription" || state === "permission") && (
            <Button onClick={() => setChangingSpace((v) => !v)}>使用其他企业账号</Button>
          )}
          {changingSpace && (
            <>
              <Text>企业编号</Text>
              <Input
                value={company}
                className="company-code"
                placeholder="企业管理员提供的编号"
                onInput={(e) => {
                  setCompany(e.detail.value);
                  setCompanyError("");
                }}
                onConfirm={switchCompany}
              />
              {companyError ? <Text className="company-err-text">{companyError}</Text> : null}
              <Button onClick={switchCompany}>前往企业登录</Button>
            </>
          )}
          <Button onClick={goHome}>返回首页</Button>
        </>
      ) : (
        <View className="access-pending">
          <View className="pending-bar first" />
          <View className="pending-bar" />
          <View className="pending-bar" />
        </View>
      )}
    </View>
  );
}

export default ReAccessNotice;
