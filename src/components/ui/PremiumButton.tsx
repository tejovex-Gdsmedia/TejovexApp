import { useState } from "react";
import {
  Animated,
  Pressable,
  Text,
  ActivityIndicator,
  StyleSheet,
  GestureResponderEvent,
  ViewStyle,
} from "react-native";
import { colors } from "../../constants/colors";
import { shadows, surfaces } from "../../constants/surfaces";
import { webData } from "../../web/globalStyles";

interface PremiumButtonProps {
  label: string;
  onPress: (e: GestureResponderEvent) => void;
  loading?: boolean;
  disabled?: boolean;
  variant?: "primary" | "outline" | "danger";
  accessibilityLabel?: string;
  style?: ViewStyle;
}

export default function PremiumButton({
  label,
  onPress,
  loading = false,
  disabled = false,
  variant = "primary",
  accessibilityLabel,
  style,
}: PremiumButtonProps) {
  const [scale] = useState(() => new Animated.Value(1));

  const pressIn = () =>
    Animated.spring(scale, { toValue: 0.97, useNativeDriver: true, speed: 40 }).start();
  const pressOut = () =>
    Animated.spring(scale, { toValue: 1, useNativeDriver: true, speed: 40 }).start();

  const isOutline = variant === "outline";
  const isDanger = variant === "danger";

  return (
    <Animated.View style={[{ transform: [{ scale }] }, style]}>
      <Pressable
        onPress={onPress}
        onPressIn={pressIn}
        onPressOut={pressOut}
        disabled={disabled || loading}
        {...webData({ hover: isDanger ? "danger" : isOutline ? "quiet" : "primary" })}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? label}
        style={({ pressed }) => [
          styles.base,
          isOutline && styles.outline,
          isDanger && styles.danger,
          !isOutline && !isDanger && styles.primary,
          pressed && (isOutline || isDanger) && styles.pressed,
          (disabled || loading) && styles.disabled,
        ]}
      >
        {loading ? (
          <ActivityIndicator color={isOutline ? colors.primary : colors.white} />
        ) : (
          <Text
            style={[
              styles.label,
              isOutline && styles.outlineLabel,
              isDanger && styles.dangerLabel,
            ]}
          >
            {label}
          </Text>
        )}
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: 44,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
  },
  primary: { backgroundColor: colors.primary, borderColor: colors.primary, boxShadow: shadows.onColor },
  outline: { ...surfaces.raisedSmall },
  danger: { ...surfaces.raisedSmall },
  pressed: { boxShadow: shadows.pressed },
  disabled: { opacity: 0.6 },
  label: { color: colors.white, fontSize: 14, fontWeight: "600" },
  outlineLabel: { color: colors.text },
  dangerLabel: { color: colors.danger },
});
