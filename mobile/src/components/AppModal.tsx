import { PropsWithChildren } from "react";
import { Button, Text, View } from "@tarojs/components";
import "./ui-components.scss";

export interface AppModalProps extends PropsWithChildren {
  visible: boolean;
  title?: string;
  subtitle?: string;
  mode?: "dialog" | "sheet";
  confirmText?: string;
  cancelText?: string;
  confirmType?: "primary" | "danger" | "success";
  showCancel?: boolean;
  showFooter?: boolean;
  loading?: boolean;
  closeOnMask?: boolean;
  onClose?: () => void;
  onCancel?: () => void;
  onConfirm?: () => void;
}

export function AppModal({
  visible,
  title = "提示",
  subtitle = "",
  mode = "dialog",
  confirmText = "确定",
  cancelText = "取消",
  confirmType = "primary",
  showCancel = true,
  showFooter = true,
  loading = false,
  closeOnMask = true,
  onClose,
  onCancel,
  onConfirm,
  children
}: AppModalProps) {
  if (!visible) return null;

  const handleClose = () => {
    onClose?.();
  };

  const handleCancel = () => {
    onCancel?.();
    onClose?.();
  };

  return (
    <View
      className="modal-overlay"
      onClick={() => {
        if (closeOnMask) handleClose();
      }}
    >
      <View
        className={`modal-container ${mode === "sheet" ? "is-sheet" : "is-dialog"}`}
        onClick={(e) => e.stopPropagation()}
      >
        <View className="modal-header">
          <View className="title-group">
            <Text className="modal-title">{title}</Text>
            {subtitle ? <Text className="modal-subtitle">{subtitle}</Text> : null}
          </View>
          <View className="modal-close" onClick={handleClose}>
            <Text className="close-icon">✕</Text>
          </View>
        </View>

        <View className="modal-body">{children}</View>

        {showFooter && (
          <View className="modal-footer">
            {showCancel && (
              <Button className="btn btn-cancel" onClick={handleCancel}>
                {cancelText}
              </Button>
            )}
            <Button
              className={`btn btn-confirm btn-${confirmType}`}
              loading={loading}
              disabled={loading}
              onClick={() => onConfirm?.()}
            >
              {confirmText}
            </Button>
          </View>
        )}
      </View>
    </View>
  );
}

export default AppModal;
