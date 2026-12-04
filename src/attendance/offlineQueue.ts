// Check-ins made while the phone had no internet. The server can't confirm
// them afterwards, so they're sent as correction requests with their
// original time, for a manager and HR to approve.

import AsyncStorage from "@react-native-async-storage/async-storage";
import { applyRegularizationRequest, fetchMyRegularizationRequests } from "./api";
import { istDate } from "./rules";
import { PunchType } from "./types";

const STORAGE_KEY = "attendance:punch-queue";

interface SavedPunch {
  userId: string;
  type: PunchType;
  /** When the person checked in or out. */
  queuedAt: string;
}

async function getSaved(): Promise<SavedPunch[]> {
  const raw = await AsyncStorage.getItem(STORAGE_KEY);
  return raw ? (JSON.parse(raw) as SavedPunch[]) : [];
}

export async function queuePunch(userId: string, type: PunchType): Promise<void> {
  const saved = await getSaved();
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify([...saved, { userId, type, queuedAt: new Date().toISOString() }]));
}

let sending = false;

/** Sends this person's saved check-ins. Any that can't be sent wait for the next try. */
export async function sendSavedPunches(userId: string): Promise<void> {
  if (sending) return;
  sending = true;
  try {
    const mine = (await getSaved()).filter((p) => p.userId === userId);
    if (mine.length === 0) return;
    // A request can arrive even when its reply is lost, so check before sending again.
    const sent = new Set(
      (await fetchMyRegularizationRequests(userId)).map((r) => `${r.type} ${new Date(r.requestedTime).getTime()}`)
    );
    for (const punch of mine) {
      if (!sent.has(`${punch.type} ${new Date(punch.queuedAt).getTime()}`)) {
        const result = await applyRegularizationRequest({
          punchDate: istDate(new Date(punch.queuedAt)),
          type: punch.type,
          requestedTime: punch.queuedAt,
          reason: "Saved on the phone while offline",
        });
        if (!result.ok && result.reason === "error") continue;
      }
      const rest = (await getSaved()).filter((p) => p.userId !== userId || p.queuedAt !== punch.queuedAt);
      await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(rest));
    }
  } finally {
    sending = false;
  }
}
