import { type ReactNode } from "react";
import { Text, View } from "@tarojs/components";

export function MobileFormGroup({
  title,
  hint,
  children
}: {
  title?: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <View className="ds-form-section">
      {title || hint ? (
        <View className="ds-form-section-head">
          <Text className="ds-form-section-title">{title || ""}</Text>
          {hint ? <Text className="ds-form-section-hint">{hint}</Text> : null}
        </View>
      ) : null}
      <View className="ds-form-group">{children}</View>
    </View>
  );
}

export function MobileFormRow({
  label,
  required,
  stacked,
  children
}: {
  label: string;
  required?: boolean;
  stacked?: boolean;
  children: ReactNode;
}) {
  return (
    <View className={`ds-form-row${stacked ? " ds-form-row-stack" : ""}`}>
      <Text className="ds-form-label">
        {label}
        {required ? <Text className="ds-form-req">*</Text> : null}
      </Text>
      <View className={stacked ? "" : "ds-form-control"}>{children}</View>
    </View>
  );
}
