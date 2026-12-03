import { ReactElement } from "react";
import { Stack } from "expo-router";
import Screen from "../../../src/components/layout/Screen";
import { isWeb } from "../../../src/constants/layout";
import { colors } from "../../../src/constants/colors";

// Task screens use the native stack header; on web they get the same page
// header as every other screen.
function webScreenLayout({ children }: { children: ReactElement }) {
  return <Screen>{children}</Screen>;
}

const screenOptions = {
  headerShown: !isWeb,
  headerStyle: { backgroundColor: colors.card },
  headerTintColor: colors.text,
  headerTitleStyle: { fontWeight: "700" as const },
};
const detailOptions = { title: "Task" };
const newOptions = { title: "New Task" };
const editOptions = { title: "Edit Task" };

export default function TaskStackLayout() {
  return (
    <Stack screenOptions={screenOptions} screenLayout={isWeb ? webScreenLayout : undefined}>
      <Stack.Screen name="[id]" options={detailOptions} />
      <Stack.Screen name="new" options={newOptions} />
      <Stack.Screen name="edit/[id]" options={editOptions} />
    </Stack>
  );
}
