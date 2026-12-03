import { StyleSheet, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { colors } from "../../constants/colors";

/** The folded kite from the Tejovex mark, pinned to the right edge of a navy panel. */
export default function Facet({ width = 240, height }: { width?: number; height?: number }) {
  return (
    <View style={[styles.wrap, { width }, height ? { height, bottom: "auto" } : null]} pointerEvents="none">
      <Svg width="100%" height="100%" viewBox="0 0 240 208" preserveAspectRatio="xMaxYMid slice">
        <Path fill={colors.sky} d="M240 0 96 24 150 104Z" />
        <Path fill={colors.primary} d="M240 0 150 104 186 190Z" />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({ wrap: { position: "absolute", top: 0, right: 0, bottom: 0 } });
