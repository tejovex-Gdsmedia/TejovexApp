import { RefreshControl } from "react-native";
import { colors } from "../../constants/colors";
import { isWeb } from "../../constants/layout";

/** Pull-to-refresh for a ScrollView. Browsers have no such gesture, so web gets none. */
export function pageRefresh(refreshing: boolean, onRefresh: () => void) {
  if (isWeb) return undefined;
  return <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} colors={[colors.primary]} />;
}
