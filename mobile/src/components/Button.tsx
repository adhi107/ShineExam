import React from "react";
import {
  TouchableOpacity,
  Text,
  ActivityIndicator,
  StyleSheet,
  ViewStyle,
  TextStyle,
  TouchableOpacityProps,
  StyleProp,
  View,
} from "react-native";
import { useTenant, defaultThemeColors } from "../context/TenantContext";

export type ButtonVariant =
  | "primary"
  | "secondary"
  | "outline"
  | "danger"
  | "ghost"
  | "warning"
  | "success";

export type ButtonSize = "sm" | "md" | "lg";

export interface ButtonProps extends TouchableOpacityProps {
  title: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  icon?: React.ReactNode;
  iconPosition?: "left" | "right";
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
}

export const Button: React.FC<ButtonProps> = ({
  title,
  variant = "primary",
  size = "md",
  loading = false,
  disabled = false,
  icon,
  iconPosition = "left",
  style,
  textStyle,
  ...props
}) => {
  const { theme } = useTenant();

  // Extract colors from theme or fallback to defaults
  const colors = theme?.colors || defaultThemeColors;
  const primaryColor = colors.primary || theme?.primaryColor || defaultThemeColors.primary;
  const dangerColor = colors.danger || defaultThemeColors.danger;
  const warningColor = colors.warning || defaultThemeColors.warning;
  const successColor = colors.success || defaultThemeColors.success;
  const textSecondaryColor = colors.textSecondary || defaultThemeColors.textSecondary;

  const getVariantStyles = (): { container: ViewStyle; text: TextStyle } => {
    switch (variant) {
      case "secondary":
        return {
          container: {
            backgroundColor: disabled ? "#f8fafc" : "#f1f5f9",
            borderWidth: 1,
            borderColor: disabled ? "#e2e8f0" : "#cbd5e1",
          },
          text: {
            color: disabled ? "#94a3b8" : "#0f172a",
          },
        };
      case "outline":
        return {
          container: {
            backgroundColor: "transparent",
            borderWidth: 1.5,
            borderColor: disabled ? "#cbd5e1" : primaryColor,
          },
          text: {
            color: disabled ? "#94a3b8" : primaryColor,
          },
        };
      case "danger":
        return {
          container: {
            backgroundColor: disabled ? "#fca5a5" : dangerColor,
            borderWidth: 0,
          },
          text: {
            color: "#ffffff",
          },
        };
      case "warning":
        return {
          container: {
            backgroundColor: disabled ? "#fde68a" : warningColor,
            borderWidth: 0,
          },
          text: {
            color: "#ffffff",
          },
        };
      case "success":
        return {
          container: {
            backgroundColor: disabled ? "#86efac" : successColor,
            borderWidth: 0,
          },
          text: {
            color: "#ffffff",
          },
        };
      case "ghost":
        return {
          container: {
            backgroundColor: "transparent",
            borderWidth: 0,
          },
          text: {
            color: disabled ? "#94a3b8" : textSecondaryColor,
          },
        };
      case "primary":
      default:
        return {
          container: {
            backgroundColor: disabled ? "#94a3b8" : primaryColor,
            borderWidth: 0,
          },
          text: {
            color: "#ffffff",
          },
        };
    }
  };

  const getSizeStyles = (): { container: ViewStyle; text: TextStyle } => {
    switch (size) {
      case "sm":
        return {
          container: { paddingVertical: 7, paddingHorizontal: 12, borderRadius: 8 },
          text: { fontSize: 13, fontWeight: "700" },
        };
      case "lg":
        return {
          container: { paddingVertical: 15, paddingHorizontal: 24, borderRadius: 12 },
          text: { fontSize: 16, fontWeight: "800" },
        };
      case "md":
      default:
        return {
          container: { paddingVertical: 12, paddingHorizontal: 18, borderRadius: 10 },
          text: { fontSize: 15, fontWeight: "700" },
        };
    }
  };

  const variantStyles = getVariantStyles();
  const sizeStyles = getSizeStyles();
  const isSpinnerLight = variant === "primary" || variant === "danger" || variant === "success" || variant === "warning";

  return (
    <TouchableOpacity
      activeOpacity={0.8}
      disabled={disabled || loading}
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled || loading, busy: loading }}
      style={[
        styles.base,
        variantStyles.container,
        sizeStyles.container,
        disabled && styles.disabled,
        style,
      ]}
      {...props}
    >
      {loading ? (
        <View style={styles.loadingRow}>
          <ActivityIndicator
            size="small"
            color={isSpinnerLight ? "#ffffff" : primaryColor}
          />
          {title ? (
            <Text
              style={[
                styles.textBase,
                variantStyles.text,
                sizeStyles.text,
                styles.loadingText,
                textStyle,
              ]}
            >
              {title}
            </Text>
          ) : null}
        </View>
      ) : (
        <View style={styles.contentRow}>
          {icon && iconPosition === "left" && <View style={styles.leftIconWrap}>{icon}</View>}
          <Text
            style={[
              styles.textBase,
              variantStyles.text,
              sizeStyles.text,
              textStyle,
            ]}
          >
            {title}
          </Text>
          {icon && iconPosition === "right" && <View style={styles.rightIconWrap}>{icon}</View>}
        </View>
      )}
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  base: {
    alignItems: "center",
    justifyContent: "center",
  },
  contentRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
  },
  loadingRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  loadingText: {
    opacity: 0.8,
  },
  textBase: {
    textAlign: "center",
    letterSpacing: 0.2,
  },
  leftIconWrap: {
    marginRight: 8,
  },
  rightIconWrap: {
    marginLeft: 8,
  },
  disabled: {
    opacity: 0.7,
  },
});

export default Button;
