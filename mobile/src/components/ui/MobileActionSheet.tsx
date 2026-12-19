import { Button, Text, View } from "@tarojs/components";

export interface MobileActionSheetItem {
  key: string;
  label: string;
  danger?: boolean;
  onClick: () => void;
}

export interface MobileActionSheetProps {
  visible: boolean;
  title?: string;
  items: MobileActionSheetItem[];
  onClose: () => void;
}

export function MobileActionSheet({ visible, title, items, onClose }: MobileActionSheetProps) {
  if (!visible) return null;

  return (
    <View className="ds-as-mask" onClick={onClose}>
      <View className="ds-as-wrap" onClick={(e) => e.stopPropagation()}>
        <View className="ds-as-group">
          {title ? (
            <View className="ds-as-title">
              <Text>{title}</Text>
            </View>
          ) : null}
          {items.map((item) => (
            <Button
              key={item.key}
              className={`ds-as-item${item.danger ? " is-danger" : ""}`}
              onClick={() => {
                onClose();
                item.onClick();
              }}
            >
              {item.label}
            </Button>
          ))}
        </View>
        <Button className="ds-as-cancel" onClick={onClose}>
          取消
        </Button>
      </View>
    </View>
  );
}

export default MobileActionSheet;
