import { useState } from "react";
import { TextInput, TextInputProps, StyleSheet, Pressable, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { colors } from "../../constants/colors";
import { shadows, surfaces } from "../../constants/surfaces";

export default function PremiumInput(props: TextInputProps) {
  const [focused, setFocused] = useState(false);
  const [visible, setVisible] = useState(false);

  const isPassword = props.secureTextEntry === true;

  const input = (
    <TextInput
      {...props}
      secureTextEntry={isPassword ? !visible : false}
      placeholderTextColor={colors.muted}
      onFocus={(e) => {
        setFocused(true);
        props.onFocus?.(e);
      }}
      onBlur={(e) => {
        setFocused(false);
        props.onBlur?.(e);
      }}
      style={[styles.input, focused && styles.focused, isPassword && styles.inputWithEye, props.style]}
    />
  );

  if (!isPassword) return input;

  return (
    <View style={[styles.wrapper, focused && styles.wrapperFocused]}>
      <TextInput
        {...props}
        secureTextEntry={!visible}
        placeholderTextColor={colors.muted}
        onFocus={(e) => {
          setFocused(true);
          props.onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          props.onBlur?.(e);
        }}
        style={[styles.inputInner, props.style]}
      />
      <Pressable
        onPress={() => setVisible((v) => !v)}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel={visible ? "Hide password" : "Show password"}
        style={styles.eyeBtn}
      >
        <Ionicons
          name={visible ? "eye-outline" : "eye-off-outline"}
          size={20}
          color={colors.muted}
        />
      </Pressable>
    </View>
  );
}

// Drawn as a shadow so the box doesn't change size on focus.
const focusRing = { boxShadow: `${shadows.pressed}, 0px 0px 0px 1px ${colors.primary}` };

const styles = StyleSheet.create({
  input: {
    ...surfaces.pressed,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 15,
    color: colors.text,
  },
  inputWithEye: {
    paddingRight: 48,
  },
  focused: {
    borderColor: colors.primary,
    ...focusRing,
  },
  wrapper: {
    flexDirection: "row",
    alignItems: "center",
    ...surfaces.pressed,
    borderRadius: 10,
  },
  wrapperFocused: {
    borderColor: colors.primary,
    ...focusRing,
  },
  inputInner: {
    flex: 1,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 15,
    color: colors.text,
  },
  eyeBtn: {
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
});
