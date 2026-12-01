// A stable per-install identifier used to bind fingerprint/Face Unlock
// check-in to one physical device (see record_punch() in
// supabase/migrations/add_device_binding.sql — biometric templates
// themselves are never readable by any app, so this is the closest
// enforceable proxy for "this employee's device").
//
// Generated once and stored in SecureStore (the OS keychain/keystore), so
// it survives app restarts but resets on uninstall — reinstalling counts
// as a new device, which is the conservative, safe default.

import * as SecureStore from "expo-secure-store";
import * as Crypto from "expo-crypto";

// SecureStore keys may only contain alphanumerics, ".", "-", "_" — no ":".
const KEY = "attendance-device-id";

export async function getDeviceId(): Promise<string> {
  const existing = await SecureStore.getItemAsync(KEY);
  if (existing) return existing;

  const id = Crypto.randomUUID();
  await SecureStore.setItemAsync(KEY, id);
  return id;
}
