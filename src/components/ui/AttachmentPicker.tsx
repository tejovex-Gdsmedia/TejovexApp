import { useState } from "react";
import { View, Text, Pressable, StyleSheet, Platform } from "react-native";
import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import { Ionicons } from "@expo/vector-icons";
import { colors } from "../../constants/colors";
import { surfaces } from "../../constants/surfaces";
import { PickedFile } from "../../types/task";
import AppDialog from "./AppDialog";

interface Props {
  files: PickedFile[];
  onAdd: (files: PickedFile[]) => void;
  onRemove: (index: number) => void;
  showMic?: boolean;
}

/** Opens a hidden <input type="file"> on web */
function webFilePick(
  accept: string,
  multiple: boolean,
  onPick: (files: PickedFile[]) => void
) {
  const input = document.createElement("input");
  input.type = "file";
  input.multiple = multiple;
  input.accept = accept;
  input.onchange = () => {
    const fileList = input.files;
    if (!fileList) return;
    const picked: PickedFile[] = Array.from(fileList).map((f) => ({
      uri: URL.createObjectURL(f),
      name: f.name,
      mimeType: f.type || "application/octet-stream",
      size: f.size,
    }));
    onPick(picked);
  };
  input.click();
}

export default function AttachmentPicker({
  files,
  onAdd,
  onRemove,
  showMic = false,
}: Props) {
  const [problem, setProblem] = useState<string | null>(null);

  const addPhotos = (result: ImagePicker.ImagePickerResult) => {
    if (result.canceled) return;
    onAdd(
      result.assets.map((a) => ({
        uri: a.uri,
        name: a.fileName ?? `photo_${Date.now()}.jpg`,
        mimeType: a.mimeType ?? "image/jpeg",
        size: a.fileSize,
      }))
    );
  };

  const pickFromGallery = async () => {
    if (Platform.OS === "web") {
      webFilePick("image/*,video/*", true, onAdd);
      return;
    }
    try {
      addPhotos(
        await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ["images", "videos"],
          allowsMultipleSelection: true,
          quality: 0.8,
        })
      );
    } catch (e) {
      console.warn("Image picker failed:", e);
      setProblem("Could not open your photos. Please try again.");
    }
  };

  const takePhoto = async () => {
    try {
      const { granted } = await ImagePicker.requestCameraPermissionsAsync();
      if (!granted) {
        setProblem("Allow camera access for this app in your phone's settings.");
        return;
      }
      addPhotos(await ImagePicker.launchCameraAsync({ quality: 0.8 }));
    } catch (e) {
      console.warn("Camera failed:", e);
      setProblem("Could not open the camera. Please try again.");
    }
  };

  const pickDocument = async () => {
    if (Platform.OS === "web") {
      webFilePick("*/*", true, onAdd);
      return;
    }
    try {
      const result = await DocumentPicker.getDocumentAsync({ multiple: true });
      if (!result.canceled) {
        onAdd(
          result.assets.map((a) => ({
            uri: a.uri,
            name: a.name,
            mimeType: a.mimeType ?? "application/octet-stream",
            size: a.size,
          }))
        );
      }
    } catch (e) {
      console.warn("Document picker failed:", e);
      setProblem("Could not open your files. Please try again.");
    }
  };

  return (
    <View>
      <View style={styles.iconRow}>
        {showMic ? (
          <Pressable
            style={styles.iconBtn}
            onPress={() => {}}
            accessibilityLabel="Voice note (coming soon)"
          >
            <Ionicons name="mic-outline" size={22} color={colors.muted} />
          </Pressable>
        ) : null}
        <Pressable
          style={styles.iconBtn}
          onPress={pickFromGallery}
          accessibilityLabel="Pick image from gallery"
        >
          <Ionicons
            name="image-outline"
            size={22}
            color={colors.text}
          />
        </Pressable>
        <Pressable
          style={styles.iconBtn}
          onPress={pickDocument}
          accessibilityLabel="Pick document file"
        >
          <Ionicons
            name="document-outline"
            size={22}
            color={colors.text}
          />
        </Pressable>
        {Platform.OS === "web" ? null : (
          <Pressable
            style={styles.iconBtn}
            onPress={takePhoto}
            accessibilityLabel="Take a photo"
          >
            <Ionicons
              name="camera-outline"
              size={22}
              color={colors.text}
            />
          </Pressable>
        )}
      </View>

      <AppDialog
        visible={!!problem}
        title="Nothing was attached"
        message={problem ?? ""}
        onDismiss={() => setProblem(null)}
      />

      {files.map((f, i) => (
        <View key={`${f.name}-${i}`} style={styles.fileRow}>
          <Ionicons
            name={
              f.mimeType.startsWith("image") || f.mimeType.startsWith("video")
                ? "image-outline"
                : "document-outline"
            }
            size={16}
            color={colors.primary}
          />
          <Text style={styles.fileName} numberOfLines={1}>
            {f.name}
          </Text>
          {f.size ? (
            <Text style={styles.fileSize}>
              {(f.size / 1024).toFixed(0)} KB
            </Text>
          ) : null}
          <Pressable
            onPress={() => onRemove(i)}
            hitSlop={8}
            accessibilityLabel={`Remove ${f.name}`}
            accessibilityRole="button"
          >
            <Ionicons name="close-circle" size={18} color={colors.muted} />
          </Pressable>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  iconRow: { flexDirection: "row", gap: 10, marginTop: 8 },
  iconBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    ...surfaces.raisedSmall,
    alignItems: "center",
    justifyContent: "center",
  },
  fileRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    ...surfaces.raisedSmall,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginTop: 6,
  },
  fileName: { flex: 1, fontSize: 13, color: colors.text },
  fileSize: { fontSize: 11, color: colors.muted },
});
