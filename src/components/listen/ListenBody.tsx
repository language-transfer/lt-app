import { FontAwesome5, MaterialIcons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Animated,
  Easing,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  View,
} from "react-native";

import ListenScrubber from "@/src/components/listen/ListenScrubber";
import CourseData from "@/src/data/courseData";
import {
  useCurrentCourse,
  useCurrentCourseColors,
  useCurrentLesson,
} from "@/src/hooks/useCourseLessonData";
import { stopLessonAudio, useLessonAudio } from "@/src/services/audioPlayer";
import {
  CourseDownloadManager,
  useLessonDownloadStatus,
} from "@/src/services/downloadManager";
import { markLessonFinished } from "@/src/storage/persistence";
import { useLogger } from "@/src/utils/log";
import { SafeAreaView } from "react-native-safe-area-context";

const ListenBody = () => {
  const course = useCurrentCourse();
  const lesson = useCurrentLesson();
  const controls = useLessonAudio(course, lesson);
  const downloadStatus = useLessonDownloadStatus(course, lesson);
  const downloaded = downloadStatus === "downloaded";
  const [busyAction, setBusyAction] = useState<"download" | "delete" | null>(
    null
  );
  const [sheetOpen, setSheetOpen] = useState(false);
  const router = useRouter();
  const latestPositionRef = useRef(0);
  const sheetAnim = useRef(new Animated.Value(0)).current;

  const lessonTitle =
    controls.title ??
    CourseData.getLessonDisplayData(course, lesson, downloaded).title;
  const lessonDuration =
    controls.duration ||
    CourseData.getLessonDisplayData(course, lesson, downloaded).duration;
  const colors = useCurrentCourseColors();
  const log = useLogger({
    surface: "listen_screen",
  });

  useEffect(() => {
    latestPositionRef.current = controls.position;
  }, [controls.position]);

  const openSheet = () => {
    if (sheetOpen) {
      return;
    }
    log({
      action: "open_bottom_sheet",
      position: latestPositionRef.current,
    });
    sheetAnim.setValue(0);
    setSheetOpen(true);
    requestAnimationFrame(() => {
      Animated.timing(sheetAnim, {
        toValue: 1,
        duration: 220,
        easing: Easing.out(Easing.ease),
        useNativeDriver: true,
      }).start();
    });
  };

  const closeSheet = () => {
    if (!sheetOpen) {
      return;
    }
    log({
      action: "close_bottom_sheet",
      position: latestPositionRef.current,
    });
    Animated.timing(sheetAnim, {
      toValue: 0,
      duration: 200,
      easing: Easing.in(Easing.ease),
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished) {
        setSheetOpen(false);
      }
    });
  };

  const handleDownloadToggle = async () => {
    if (downloaded === null) {
      return;
    }

    setBusyAction(downloaded ? "delete" : "download");
    try {
      if (downloaded) {
        log({
          action: "delete_download",
          surface: "listen_bottom_sheet",
        });
        await stopLessonAudio();
        await CourseDownloadManager.unrequestDownload(course, lesson);
      } else {
        log({
          action: "download_lesson",
          surface: "listen_bottom_sheet",
        });
        await CourseDownloadManager.requestDownload(course, lesson);
      }
    } catch (err) {
      Alert.alert(
        downloaded ? "Unable to delete download" : "Unable to download lesson",
        err instanceof Error ? err.message : "Unknown error"
      );
      log({
        action: downloaded ? "delete_download_error" : "download_error",
        surface: "listen_bottom_sheet",
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleMarkFinished = async () => {
    closeSheet();
    log({
      action: "mark_finished",
      surface: "listen_bottom_sheet",
      position: controls.position,
    });
    await markLessonFinished(course, lesson);
    router.back();
  };

  if (controls.error) {
    return (
      <View
        style={[styles.errorContainer, { backgroundColor: colors?.background }]}
      >
        <Text style={[styles.errorText, { color: colors?.text }]}>
          {controls.error.message}
        </Text>
      </View>
    );
  }

  return (
    <View style={[styles.body, { backgroundColor: colors?.background }]}>
      <View style={styles.lessonName}>
        <Text style={[styles.courseTitle, { color: colors?.text }]}>
          {CourseData.getCourseShortTitle(course)}
        </Text>
        <Text style={[styles.lesson, { color: colors?.text }]}>
          {lessonTitle}
        </Text>
      </View>

      <View style={styles.icons}>
        <Pressable
          onPress={() => controls.skipBack()}
          android_ripple={{ color: "rgba(255,255,255,0.2)", borderless: true }}
        >
          <MaterialIcons name="replay-10" size={42} color={colors?.text} />
        </Pressable>

        {controls.ready ? (
          <Pressable
            onPress={() => controls.toggle()}
            android_ripple={{
              color: "rgba(255,255,255,0.2)",
              borderless: true,
            }}
            style={styles.playButton}
            aria-label={controls.playing ? "Pause" : "Play"}
          >
            <FontAwesome5
              name={controls.playing ? "pause" : "play"}
              size={64}
              color={colors?.text}
            />
          </Pressable>
        ) : (
          <ActivityIndicator size={64} color={colors?.text} />
        )}

        <Pressable
          onPress={openSheet}
          android_ripple={{ color: "rgba(255,255,255,0.2)", borderless: true }}
        >
          <MaterialIcons name="settings" size={42} color={colors?.text} />
        </Pressable>
      </View>

      {Platform.OS === "android" && controls.ready && (
        <Pressable
          accessibilityRole="switch"
          accessibilityLabel="Auto-pause before answers"
          accessibilityState={{ checked: controls.autoPauseEnabled }}
          style={[styles.autoPauseCard, { borderColor: colors?.text }]}
          onPress={() => controls.setAutoPauseEnabled(!controls.autoPauseEnabled).catch((error) =>
            Alert.alert("Unable to change auto-pause", String(error))
          )}
        >
          <View style={styles.autoPauseText}>
            <Text style={[styles.autoPauseTitle, { color: colors?.text }]}>
              Auto-pause before answers
            </Text>
            <Text style={[styles.autoPauseSubtitle, { color: colors?.text }]}>
              {controls.autoPauseEnabled
                ? controls.autoPauseStatus || "Waiting for lesson"
                : "Off • normal playback"}
            </Text>
          </View>
          <Switch
            accessible={false}
            value={controls.autoPauseEnabled}
            onValueChange={(value) => controls.setAutoPauseEnabled(value).catch((error) =>
              Alert.alert("Unable to change auto-pause", String(error))
            )}
          />
        </Pressable>
      )}

      <ListenScrubber
        position={controls.position}
        duration={lessonDuration}
        seekTo={controls.seekTo}
      />

      {sheetOpen ? (
        <Modal
          animationType="none"
          transparent
          visible={sheetOpen}
          onRequestClose={closeSheet}
        >
          <SafeAreaView style={{ flex: 1 }}>
            <View style={styles.sheetOverlay}>
              <Animated.View
                style={[
                  styles.sheetBackdrop,
                  {
                    opacity: sheetAnim.interpolate({
                      inputRange: [0, 1],
                      outputRange: [0, 0.35],
                    }),
                  },
                ]}
              >
                <Pressable
                  style={StyleSheet.absoluteFill}
                  onPress={closeSheet}
                />
              </Animated.View>
              <Animated.View
                style={[
                  styles.sheetContainer,
                  {
                    transform: [
                      {
                        translateY: sheetAnim.interpolate({
                          inputRange: [0, 1],
                          outputRange: [400, 0],
                        }),
                      },
                    ],
                  },
                ]}
              >
                <View style={styles.sheetHandle} />
                <SheetRow
                  label="Mark as finished"
                  icon={<FontAwesome5 name="check" size={20} color="#222" />}
                  onPress={handleMarkFinished}
                />
                <SheetRow
                  label={
                    downloaded ? "Delete download" : "Download for offline"
                  }
                  icon={
                    busyAction || downloaded === null ? (
                      <ActivityIndicator size="small" color="#555" />
                    ) : (
                      <FontAwesome5
                        name={downloaded ? "trash" : "download"}
                        size={18}
                        color="#222"
                      />
                    )
                  }
                  disabled={busyAction !== null || downloaded === null}
                  onPress={async () => {
                    await handleDownloadToggle();
                    closeSheet();
                  }}
                />
              </Animated.View>
            </View>
          </SafeAreaView>
        </Modal>
      ) : null}
    </View>
  );
};

const SheetRow = ({
  label,
  icon,
  onPress,
  disabled,
}: {
  label: string;
  icon: React.ReactNode;
  onPress: () => void | Promise<void>;
  disabled?: boolean;
}) => (
  <Pressable
    android_ripple={{ color: "rgba(0,0,0,0.08)" }}
    onPress={onPress}
    disabled={disabled}
  >
    <View style={[styles.sheetRow, disabled && styles.sheetRowDisabled]}>
      <Text style={styles.sheetRowText}>{label}</Text>
      <View style={styles.sheetRowIcon}>{icon}</View>
    </View>
  </Pressable>
);

const styles = StyleSheet.create({
  body: {
    flex: 1,
    alignItems: "center",
    justifyContent: "space-around",
    paddingHorizontal: 24,
    paddingBottom: 32,
  },
  autoPauseCard: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "stretch",
    justifyContent: "space-between",
    borderWidth: 2,
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 12,
  },
  autoPauseText: { flex: 1, gap: 5 },
  autoPauseTitle: { fontSize: 19, fontWeight: "bold" },
  autoPauseSubtitle: { fontSize: 13 },
  lessonName: {
    alignItems: "center",
  },
  courseTitle: {
    fontWeight: "bold",
    fontSize: 48,
  },
  lesson: {
    fontSize: 32,
  },
  icons: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    width: "100%",
  },
  playButton: {
    paddingHorizontal: 20,
  },
  errorContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
  },
  errorText: {
    fontSize: 16,
    lineHeight: 24,
    textAlign: "center",
  },
  sheetOverlay: {
    flex: 1,
    justifyContent: "flex-end",
  },
  sheetBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "#000",
  },
  sheetContainer: {
    backgroundColor: "#fff",
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    paddingVertical: 8,
    paddingBottom: 24,
    paddingHorizontal: 8,
    gap: 4,
  },
  sheetHandle: {
    alignSelf: "center",
    width: 48,
    height: 4,
    borderRadius: 2,
    backgroundColor: "#ccc",
    marginVertical: 8,
  },
  sheetRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 14,
    paddingHorizontal: 20,
  },
  sheetRowDisabled: {
    opacity: 0.5,
  },
  sheetRowText: {
    fontSize: 18,
    fontWeight: "600",
    color: "#111",
  },
  sheetRowIcon: {
    width: 28,
    alignItems: "flex-end",
  },
});

export default ListenBody;
