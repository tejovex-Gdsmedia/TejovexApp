import { File } from "expo-file-system";
import { supabase } from "../lib/supabase";

const BASE_URL = (process.env.EXPO_PUBLIC_FACE_SERVER_URL ?? "http://10.0.2.2:8000").replace(/\/$/, "");

export interface VerifyResult {
  matched: boolean;
  similarity: number;
  threshold: number;
}

// The face server verifies this token server-side (supabase.auth.get_user)
// before trusting any user_id passed alongside it — a user_id in the form
// body is never enough on its own.
async function authHeaders(): Promise<Record<string, string>> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("Not signed in.");
  return { Authorization: `Bearer ${token}` };
}

async function postForm(path: string, fields: Record<string, string>, photoUri: string): Promise<Response> {
  // RN's Blob can't be built from an ArrayBuffer/Uint8Array, and the old
  // {uri,name,type} FormData hack isn't accepted either. expo-file-system's
  // File class is a native, file-backed Blob — append it directly.
  const file = new File(photoUri);

  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.append(k, v);
  form.append("file", file, "photo.jpg");
  return fetch(`${BASE_URL}${path}`, { method: "POST", body: form, headers: await authHeaders() });
}

export async function enrollFace(userId: string, photoUri: string): Promise<{ enrolled: boolean }> {
  const res = await postForm("/enroll", { user_id: userId }, photoUri);
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.detail ?? `Enroll failed (${res.status})`);
  }
  return res.json();
}

export async function verifyFace(userId: string, photoUri: string): Promise<VerifyResult> {
  const res = await postForm("/verify", { user_id: userId }, photoUri);
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.detail ?? `Verify failed (${res.status})`);
  }
  return res.json();
}

export async function unenrollFace(userId: string): Promise<void> {
  const res = await fetch(`${BASE_URL}/unenroll/${userId}`, { method: "DELETE", headers: await authHeaders() });
  if (!res.ok) throw new Error(`Unenroll failed (${res.status})`);
}
