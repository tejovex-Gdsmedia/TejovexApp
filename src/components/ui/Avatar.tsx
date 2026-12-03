import { StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import { colors } from "../../constants/colors";

// Brand and status hues only, each dark enough for white initials.
const AVATAR_COLORS = [colors.primaryDeep, colors.primary, colors.success, colors.warning, colors.muted];

function getInitials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }
  return fullName.slice(0, 2).toUpperCase();
}

function getAvatarColor(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) & 0xffff;
  }
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}

interface AvatarProps {
  name: string;
  avatarUrl?: string | null;
  size?: number;
  borderRadius?: number;
}

// Single source of truth for "this user's picture, or initials on a
// colored circle if they have none" — used everywhere a user shows up
// (TopBar, their own profile, reportees, team list, employee detail) so a
// changed avatar_url appears consistently instead of some spots silently
// staying on initials.
export default function Avatar({ name, avatarUrl, size = 36, borderRadius }: AvatarProps) {
  const radius = borderRadius ?? size / 2;
  const style = { width: size, height: size, borderRadius: radius, backgroundColor: getAvatarColor(name) };

  if (avatarUrl) {
    return (
      <View style={[styles.wrap, style]}>
        <Image source={{ uri: avatarUrl }} style={StyleSheet.absoluteFill} contentFit="cover" />
      </View>
    );
  }

  return (
    <View style={[styles.wrap, style]}>
      <Text style={[styles.text, { fontSize: size * 0.36 }]}>{getInitials(name)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: "center", justifyContent: "center", overflow: "hidden" },
  text: { color: colors.white, fontWeight: "600" },
});
