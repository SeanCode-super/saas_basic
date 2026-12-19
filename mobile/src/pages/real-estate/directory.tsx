import { useCallback, useState } from "react";
import { Button, Text, View } from "@tarojs/components";
import ReAccessNotice from "@/components/real-estate/ReAccessNotice";
import ReBusinessDirectory from "@/components/real-estate/ReBusinessDirectory";
import ReMobileNav from "@/components/real-estate/ReMobileNav";
import { request } from "@/services/request";
import { canReadPlatformCustomers } from "@/utils/crm-navigation";
import { cachedHomeDirectory } from "@/utils/re-home-data";
import { currentReUser, estateAccessDenied, loadReDirectory, type reDomains } from "@/utils/re-navigation";
import { useEstatePageAccess } from "@/utils/re-page-access";
import { useEstateReadState } from "@/utils/re-read-state";

export default function RealEstateDirectoryPage() {
  const initialSaved = cachedHomeDirectory();
  const [groups, setGroups] = useState<typeof reDomains>(initialSaved?.groups ?? []);
  const [issue, setIssue] = useState("");
  const [busy, setBusy] = useState(false);
  const [integratedPool, setIntegratedPool] = useState(
    Boolean(initialSaved?.integrated && canReadPlatformCustomers(currentReUser()))
  );
  const directoryState = useEstateReadState(Boolean(initialSaved));

  const load = useCallback(async () => {
    setBusy(true);
    setIssue("");
    const view = directoryState.begin();
    if (view.changed) {
      const saved = cachedHomeDirectory();
      setGroups(saved?.groups ?? []);
      directoryState.setReady(Boolean(saved));
      setIntegratedPool(Boolean(saved?.integrated && canReadPlatformCustomers(currentReUser())));
    }
    try {
      const [directory, enabled] = await Promise.all([
        loadReDirectory(),
        request<boolean>({ url: "/api/crm/estate-integration", silent: true })
      ]);
      if (!view.current()) return;
      view.confirm();
      setGroups(directory);
      setIntegratedPool(Boolean(enabled && canReadPlatformCustomers(currentReUser())));
    } catch (error: any) {
      if (!view.current()) return;
      if (estateAccessDenied(error)) {
        setGroups([]);
        directoryState.setReady(false);
      }
      setIssue(error?.message || "菜单读取失败");
    } finally {
      if (view.current()) setBusy(false);
    }
  }, [directoryState]);

  const { state: estateAccess, check: retryAccess } = useEstatePageAccess("directory", () => {
    void load();
  });

  if (estateAccess !== "allowed") {
    return <ReAccessNotice state={estateAccess} onRetry={() => void retryAccess()} />;
  }

  return (
    <View className="estate-page mobile-directory">
      <ReMobileNav active="directory" title="房产业务" />
      <View className="estate-panel">
        {busy && !directoryState.ready ? (
          <Text className="estate-load-hint">正在读取岗位菜单…</Text>
        ) : issue ? (
          <Button className="ds-soft-pill" onClick={() => void load()}>
            {issue} · 重新加载
          </Button>
        ) : (
          <ReBusinessDirectory groups={groups} integratedPool={integratedPool} />
        )}
      </View>
    </View>
  );
}
