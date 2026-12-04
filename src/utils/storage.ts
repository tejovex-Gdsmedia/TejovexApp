import { Platform } from "react-native";
import { readAsStringAsync, EncodingType } from "expo-file-system/legacy";
import { supabase } from "../lib/supabase";
import { PickedFile, TaskAttachment } from "../types/task";

function decodeBase64(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

// On native, `file.uri` is a real file:// path, which expo-file-system
// reads fine. On web it's a blob: URL from URL.createObjectURL() (see
// AttachmentPicker's webFilePick / this file's webPickImage) —
// expo-file-system's readAsStringAsync is built for native file paths and
// doesn't support that scheme; it silently fails rather than throwing a
// clear error, which is what made this bug hard to spot. The browser's own
// fetch() reads a blob: URL from its own document correctly, so use that
// instead on web and hand Supabase Storage the resulting Blob directly
// (its JS client accepts Blob/ArrayBuffer/Uint8Array on web).
async function readFileBody(uri: string): Promise<Blob | Uint8Array> {
  if (Platform.OS === "web") {
    const response = await fetch(uri);
    return response.blob();
  }
  const base64 = await readAsStringAsync(uri, { encoding: EncodingType.Base64 });
  return decodeBase64(base64);
}

export async function uploadTaskFile(
  file: PickedFile,
  taskId: string,
  uploaderId: string
): Promise<string | null> {
  const ext = file.name.includes(".") ? file.name.split(".").pop()! : "bin";
  // Prefixed with the uploader's own id, matching the "avatars" bucket's
  // folder-ownership pattern — the storage RLS policies key off this
  // prefix to let only the uploader (or a manager) write/delete here.
  const path = `${uploaderId}/${taskId}/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;

  try {
    const body = await readFileBody(file.uri);

    const { error } = await supabase.storage
      .from("task-attachments")
      .upload(path, body, {
        contentType: file.mimeType || "application/octet-stream",
        upsert: false,
      });

    if (error) {
      console.warn("Storage upload error:", error.message);
      return null;
    }

    return path;
  } catch (err) {
    console.warn("Upload failed:", err);
    return null;
  }
}

/** A task's files, with private links that only work for an hour. */
export async function fetchTaskAttachments(taskId: string): Promise<TaskAttachment[]> {
  const { data: rows, error } = await supabase
    .from("task_attachments")
    .select("id, file_name, file_url")
    .eq("task_id", taskId)
    .order("created_at");
  if (error || !rows?.length) return [];

  // Files uploaded before the bucket was private were saved as a full address.
  const paths = rows.map((r) => r.file_url.split("/task-attachments/").pop() as string);
  const { data: links } = await supabase.storage.from("task-attachments").createSignedUrls(paths, 3600);
  return rows.flatMap((r, i) => {
    const url = links?.[i]?.signedUrl;
    return url ? [{ id: r.id, fileName: r.file_name, url }] : [];
  });
}

export async function uploadAvatar(file: PickedFile, userId: string): Promise<string | null> {
  const ext = file.name.includes(".") ? file.name.split(".").pop()! : "jpg";
  // Fixed path (not timestamped, unlike uploadTaskFile) so re-uploading
  // replaces the previous picture instead of accumulating old ones — the
  // "avatar upload own folder" storage policy only allows this user's own
  // id as the path prefix anyway.
  const path = `${userId}/avatar.${ext}`;

  try {
    const body = await readFileBody(file.uri);
    const { error } = await supabase.storage
      .from("avatars")
      .upload(path, body, {
        contentType: file.mimeType || "image/jpeg",
        upsert: true,
      });
    if (error) {
      console.warn("Avatar upload error:", error.message);
      return null;
    }
    const { data } = supabase.storage.from("avatars").getPublicUrl(path);
    // Bust any cached copy of the previous picture at this same URL.
    return `${data.publicUrl}?t=${Date.now()}`;
  } catch (err) {
    console.warn("Avatar upload failed:", err);
    return null;
  }
}

export interface UploadResult {
  path: string;
  file: PickedFile;
}

export async function uploadTaskFiles(
  files: PickedFile[],
  taskId: string,
  uploaderId: string
): Promise<UploadResult[]> {
  const results = await Promise.all(
    files.map(async (file) => {
      const path = await uploadTaskFile(file, taskId, uploaderId);
      return path ? { path, file } : null;
    })
  );
  return results.filter((r): r is UploadResult => r !== null);
}

export async function insertAttachmentRecords(
  uploads: UploadResult[],
  taskId: string,
  commentId: string | null,
  uploaderId: string,
  companyId: string
): Promise<void> {
  if (uploads.length === 0) return;
  const rows = uploads.map(({ path, file }) => ({
    task_id: taskId,
    comment_id: commentId,
    uploader_id: uploaderId,
    company_id: companyId,
    file_url: path,
    file_name: file.name,
    file_type: file.mimeType || null,
    file_size: file.size ?? null,
  }));

  const { error } = await supabase.from("task_attachments").insert(rows);
  if (error) console.warn("Failed to save attachment records:", error.message);
}
