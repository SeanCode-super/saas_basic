import { type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Button, Text, View } from "@tarojs/components";

const isWeapp = process.env.TARO_ENV === "weapp";

export interface MobileSheetProps {
  visible: boolean;
  title: string;
  onClose: () => void;
  cancelText?: string;
  right?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
}

export function MobileSheet({
  visible,
  title,
  onClose,
  cancelText = "取消",
  right,
  footer,
  children
}: MobileSheetProps) {
  if (!visible) return null;

  const sheetNode = (
    <View className="ds-sheet-mask" onClick={onClose}>
      <View className="ds-sheet-panel" onClick={(e) => e.stopPropagation()}>
        <View className="ds-sheet-grabber-row">
          <View className="ds-sheet-grabber" />
        </View>
        <View className="ds-sheet-head">
          <Button className="ds-sheet-cancel" onClick={onClose}>
            {cancelText}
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

  if (!isWeapp && typeof document !== "undefined" && document.body) {
    return createPortal(sheetNode, document.body);
  }
  return sheetNode;
}

export default MobileSheet;
