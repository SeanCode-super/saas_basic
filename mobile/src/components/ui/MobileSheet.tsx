import { type ReactNode } from "react";
import { Button, Text, View } from "@tarojs/components";

export interface MobileSheetProps {
  visible: boolean;
  title: string;
  onClose: () => void;
  right?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
}

export function MobileSheet({ visible, title, onClose, right, footer, children }: MobileSheetProps) {
  if (!visible) return null;

  return (
    <View className="ds-sheet-mask" onClick={onClose}>
      <View className="ds-sheet-panel" onClick={(e) => e.stopPropagation()}>
        <View className="ds-sheet-grabber-row">
          <View className="ds-sheet-grabber" />
        </View>
        <View className="ds-sheet-head">
          <Button className="ds-sheet-cancel" onClick={onClose}>
            取消
          </Button>
          <Text className="ds-sheet-title">{title}</Text>
          <View style={{ minWidth: "36px", display: "flex", justifyContent: "flex-end", zIndex: 1 }}>
            {right || null}
          </View>
        </View>
        <View className="ds-sheet-body">{children}</View>
        {footer ? <View className="ds-sheet-footer">{footer}</View> : null}
      </View>
    </View>
  );
}

export default MobileSheet;
