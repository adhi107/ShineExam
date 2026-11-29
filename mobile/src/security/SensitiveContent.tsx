import React from "react";
import { View, StyleSheet, ViewProps } from "react-native";

interface SensitiveContentProps extends ViewProps {
  children: React.ReactNode;
  module?: string;
  userId?: string;
  showWatermark?: boolean;
  watermarkOpacity?: number;
  shieldOnBackground?: boolean;
  shieldMessage?: string;
}

export const SensitiveContent: React.FC<SensitiveContentProps> = ({
  children,
  style,
  module,
  userId,
  showWatermark,
  watermarkOpacity,
  shieldOnBackground,
  shieldMessage,
  ...rest
}) => {
  return (
    <View style={[styles.container, style]} {...rest}>
      {children}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});

export default SensitiveContent;
