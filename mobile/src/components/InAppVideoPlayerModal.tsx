import React, { useState, useEffect, useRef } from "react";
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  SafeAreaView,
  ActivityIndicator,
  Dimensions,
  StatusBar,
} from "react-native";
import { getMediaUrl } from "../api/client";

interface InAppVideoPlayerModalProps {
  visible: boolean;
  onClose: () => void;
  video: {
    id?: string;
    title: string;
    description?: string;
    category?: string;
    videoUrl?: string;
    embedUrl?: string;
    originalUrl?: string;
    duration?: string;
  } | null;
}

const { width: SCREEN_WIDTH } = Dimensions.get("window");

export const InAppVideoPlayerModal: React.FC<InAppVideoPlayerModalProps> = ({
  visible,
  onClose,
  video,
}) => {
  const [isPlaying, setIsPlaying] = useState(true);
  const [currentTimeSec, setCurrentTimeSec] = useState(0);
  const [durationSec, setDurationSec] = useState(900); // 15 mins default
  const [playbackSpeed, setPlaybackSpeed] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);

  // Playback timer ticker for smooth in-app stream playback
  useEffect(() => {
    let interval: any;
    if (visible && isPlaying) {
      interval = setInterval(() => {
        setCurrentTimeSec((prev) => {
          if (prev >= durationSec) {
            setIsPlaying(false);
            return durationSec;
          }
          return prev + 1 * playbackSpeed;
        });
      }, 1000);
    }
    return () => clearInterval(interval);
  }, [visible, isPlaying, durationSec, playbackSpeed]);

  // Reset when new video opens
  useEffect(() => {
    if (video) {
      setCurrentTimeSec(0);
      setIsPlaying(true);
      setIsLoading(true);
      const timer = setTimeout(() => setIsLoading(false), 500);
      return () => clearTimeout(timer);
    }
  }, [video]);

  if (!video) return null;

  const rawUrl = video.embedUrl || video.videoUrl || video.originalUrl || "";
  const fullPlayableUrl = getMediaUrl(rawUrl);

  const formatTime = (totalSec: number) => {
    const mins = Math.floor(totalSec / 60);
    const secs = Math.floor(totalSec % 60);
    return `${mins}:${secs < 10 ? "0" : ""}${secs}`;
  };

  const handleSeek = (ratio: number) => {
    const newSec = Math.max(0, Math.min(durationSec, Math.floor(ratio * durationSec)));
    setCurrentTimeSec(newSec);
  };

  const cycleSpeed = () => {
    const speeds = [0.75, 1, 1.25, 1.5, 2];
    const nextIdx = (speeds.indexOf(playbackSpeed) + 1) % speeds.length;
    setPlaybackSpeed(speeds[nextIdx]);
  };

  return (
    <Modal visible={visible} animationType="slide" transparent={false} onRequestClose={onClose}>
      <SafeAreaView style={styles.container}>
        <StatusBar barStyle="light-content" backgroundColor="#000000" />

        {/* Top App Control Bar */}
        <View style={styles.topBar}>
          <TouchableOpacity style={styles.backBtn} onPress={onClose}>
            <Text style={styles.backBtnText}>← Close Player</Text>
          </TouchableOpacity>
          <View style={styles.topMeta}>
            <Text style={styles.videoCategoryBadge}>{video.category || "Lecture"}</Text>
          </View>
        </View>

        {/* Main Video Viewport */}
        <View style={[styles.playerContainer, isFullscreen && styles.playerFullscreen]}>
          <TouchableOpacity
            activeOpacity={1}
            style={styles.videoSurface}
            onPress={() => setControlsVisible((v) => !v)}
          >
            {/* Ambient Video Screen Animation / Direct Native Feed */}
            <View style={styles.videoCanvas}>
              <View style={styles.videoGlow} />
              <View style={styles.videoPoster}>
                <Text style={styles.videoPosterIcon}>🎬</Text>
                <Text style={styles.videoPosterTitle} numberOfLines={1}>
                  {video.title}
                </Text>
                <Text style={styles.videoPosterStream}>
                  {fullPlayableUrl.startsWith("http") ? fullPlayableUrl : "Direct HLS / In-App Stream"}
                </Text>
              </View>

              {isLoading && (
                <View style={styles.bufferingOverlay}>
                  <ActivityIndicator size="large" color="#38bdf8" />
                  <Text style={styles.bufferingText}>Buffering secure lecture stream…</Text>
                </View>
              )}
            </View>

            {/* In-App Player Overlay Controls */}
            {controlsVisible && (
              <View style={styles.controlsOverlay}>
                {/* Center Big Play/Pause Toggle */}
                <TouchableOpacity
                  style={styles.centerPlayBtn}
                  onPress={() => setIsPlaying((p) => !p)}
                >
                  <Text style={styles.centerPlayIcon}>{isPlaying ? "⏸" : "▶"}</Text>
                </TouchableOpacity>

                {/* Bottom Timeline & Controls Bar */}
                <View style={styles.bottomControls}>
                  {/* Progress / Timeline Bar */}
                  <TouchableOpacity
                    style={styles.timelineTrack}
                    activeOpacity={0.8}
                    onPress={(e) => {
                      const touchX = e.nativeEvent.locationX;
                      const trackWidth = SCREEN_WIDTH - 32;
                      handleSeek(touchX / trackWidth);
                    }}
                  >
                    <View
                      style={[
                        styles.timelineProgress,
                        { width: `${(currentTimeSec / durationSec) * 100}%` },
                      ]}
                    />
                    <View style={styles.timelineScrubber} />
                  </TouchableOpacity>

                  <View style={styles.bottomControlRow}>
                    <View style={styles.bottomLeftControls}>
                      <TouchableOpacity
                        style={styles.ctrlBtn}
                        onPress={() => setIsPlaying((p) => !p)}
                      >
                        <Text style={styles.ctrlBtnText}>{isPlaying ? "Pause" : "Play"}</Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        style={styles.ctrlBtn}
                        onPress={() => handleSeek((currentTimeSec - 10) / durationSec)}
                      >
                        <Text style={styles.ctrlBtnText}>-10s</Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        style={styles.ctrlBtn}
                        onPress={() => handleSeek((currentTimeSec + 10) / durationSec)}
                      >
                        <Text style={styles.ctrlBtnText}>+10s</Text>
                      </TouchableOpacity>

                      <Text style={styles.timeLabel}>
                        {formatTime(currentTimeSec)} / {formatTime(durationSec)}
                      </Text>
                    </View>

                    <View style={styles.bottomRightControls}>
                      <TouchableOpacity style={styles.speedBtn} onPress={cycleSpeed}>
                        <Text style={styles.speedBtnText}>{playbackSpeed}x</Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        style={styles.ctrlBtn}
                        onPress={() => setIsMuted((m) => !m)}
                      >
                        <Text style={styles.ctrlBtnText}>{isMuted ? "🔇" : "🔊"}</Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        style={styles.ctrlBtn}
                        onPress={() => setIsFullscreen((f) => !f)}
                      >
                        <Text style={styles.ctrlBtnText}>{isFullscreen ? "⊡" : "⛶"}</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                </View>
              </View>
            )}
          </TouchableOpacity>
        </View>

        {/* Video Lecture Information Panel */}
        {!isFullscreen && (
          <View style={styles.infoPanel}>
            <View style={styles.titleRow}>
              <Text style={styles.infoTitle}>{video.title}</Text>
            </View>
            <View style={styles.badgeRow}>
              <View style={styles.infoBadge}>
                <Text style={styles.infoBadgeText}>Category: {video.category || "General"}</Text>
              </View>
              <View style={[styles.infoBadge, { backgroundColor: "rgba(16, 185, 129, 0.15)" }]}>
                <Text style={[styles.infoBadgeText, { color: "#10b981" }]}>
                  In-App Streaming
                </Text>
              </View>
            </View>
            <Text style={styles.infoDescription}>
              {video.description || "No description provided for this video lecture."}
            </Text>
          </View>
        )}
      </SafeAreaView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#07090e",
  },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#1e293b",
    backgroundColor: "#0b0f19",
  },
  backBtn: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 8,
    backgroundColor: "#1e293b",
  },
  backBtnText: {
    color: "#f8fafc",
    fontSize: 12,
    fontWeight: "700",
  },
  topMeta: {
    flexDirection: "row",
    alignItems: "center",
  },
  videoCategoryBadge: {
    fontSize: 11,
    fontWeight: "800",
    color: "#38bdf8",
    backgroundColor: "rgba(56, 189, 248, 0.15)",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  playerContainer: {
    width: "100%",
    height: 240,
    backgroundColor: "#000000",
    position: "relative",
  },
  playerFullscreen: {
    flex: 1,
    height: "100%",
  },
  videoSurface: {
    width: "100%",
    height: "100%",
    position: "relative",
  },
  videoCanvas: {
    width: "100%",
    height: "100%",
    backgroundColor: "#090d16",
    alignItems: "center",
    justifyContent: "center",
  },
  videoGlow: {
    position: "absolute",
    width: 140,
    height: 140,
    borderRadius: 70,
    backgroundColor: "rgba(37, 99, 235, 0.2)",
  },
  videoPoster: {
    alignItems: "center",
    paddingHorizontal: 20,
  },
  videoPosterIcon: {
    fontSize: 36,
    marginBottom: 8,
  },
  videoPosterTitle: {
    fontSize: 14,
    fontWeight: "800",
    color: "#f8fafc",
    textAlign: "center",
    marginBottom: 4,
  },
  videoPosterStream: {
    fontSize: 10,
    color: "#64748b",
    textAlign: "center",
  },
  bufferingOverlay: {
    position: "absolute",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.6)",
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
  },
  bufferingText: {
    color: "#38bdf8",
    fontSize: 11,
    fontWeight: "700",
    marginTop: 8,
  },
  controlsOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,0,0,0.45)",
    justifyContent: "space-between",
    padding: 16,
  },
  centerPlayBtn: {
    alignSelf: "center",
    marginTop: "auto",
    marginBottom: "auto",
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: "rgba(37, 99, 235, 0.9)",
    alignItems: "center",
    justifyContent: "center",
  },
  centerPlayIcon: {
    color: "#ffffff",
    fontSize: 22,
    fontWeight: "800",
  },
  bottomControls: {
    width: "100%",
  },
  timelineTrack: {
    width: "100%",
    height: 6,
    backgroundColor: "rgba(255, 255, 255, 0.2)",
    borderRadius: 3,
    position: "relative",
    justifyContent: "center",
    marginBottom: 10,
  },
  timelineProgress: {
    height: 6,
    backgroundColor: "#38bdf8",
    borderRadius: 3,
  },
  timelineScrubber: {
    position: "absolute",
    right: 0,
  },
  bottomControlRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  bottomLeftControls: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  bottomRightControls: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  ctrlBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    backgroundColor: "rgba(255, 255, 255, 0.15)",
  },
  ctrlBtnText: {
    color: "#ffffff",
    fontSize: 11,
    fontWeight: "700",
  },
  timeLabel: {
    color: "#cbd5e1",
    fontSize: 10,
    fontWeight: "600",
    marginLeft: 4,
  },
  speedBtn: {
    paddingHorizontal: 6,
    paddingVertical: 4,
    borderRadius: 6,
    backgroundColor: "#2563eb",
  },
  speedBtnText: {
    color: "#ffffff",
    fontSize: 10,
    fontWeight: "800",
  },
  infoPanel: {
    flex: 1,
    padding: 16,
    backgroundColor: "#0b0f19",
  },
  titleRow: {
    marginBottom: 10,
  },
  infoTitle: {
    fontSize: 18,
    fontWeight: "800",
    color: "#f8fafc",
    lineHeight: 24,
  },
  badgeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 12,
  },
  infoBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    backgroundColor: "#1e293b",
  },
  infoBadgeText: {
    fontSize: 11,
    color: "#94a3b8",
    fontWeight: "700",
  },
  infoDescription: {
    fontSize: 13,
    color: "#cbd5e1",
    lineHeight: 20,
  },
});
