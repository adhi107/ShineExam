import { Linking, Alert } from "react-native";
import { getApiBaseUrl } from "../config/env";

/**
 * Resolves any relative media URL against the API server root.
 */
export function getMediaUrl(url?: string): string {
  if (!url) return "";
  const trimmed = url.trim();
  if (
    trimmed.startsWith("http://") ||
    trimmed.startsWith("https://") ||
    trimmed.startsWith("blob:") ||
    trimmed.startsWith("data:")
  ) {
    return trimmed;
  }
  const rootBase = getApiBaseUrl().replace(/\/api\/?$/, "");
  const cleanPath = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
  return `${rootBase}${cleanPath}`;
}

/**
 * Normalizes video URLs (YouTube, Vimeo, MP4 stream) to standard playable formats for mobile.
 */
export function resolvePlayableVideoUrl(rawUrl?: string): string {
  if (!rawUrl) return "";
  const clean = rawUrl.trim();

  // YouTube Shorts
  const shortsMatch = clean.match(
    /(?:youtube\.com\/shorts\/|youtu\.be\/shorts\/)([A-Za-z0-9_-]+)/i
  );
  if (shortsMatch) {
    const vid = shortsMatch[1].split("?")[0].split("&")[0];
    return `https://www.youtube.com/watch?v=${vid}`;
  }

  // YouTube standard watch or embed or live
  const ytMatch = clean.match(
    /(?:(?:www\.|m\.)?youtube\.com\/(?:watch\?v=|embed\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]+)/i
  );
  if (ytMatch) {
    const vid = ytMatch[1].split("?")[0].split("&")[0];
    return `https://www.youtube.com/watch?v=${vid}`;
  }

  // Vimeo
  const vimeoMatch = clean.match(/vimeo\.com\/(?:video\/)?(\d+)/i);
  if (vimeoMatch) {
    return `https://vimeo.com/${vimeoMatch[1]}`;
  }

  // Direct server stream or relative path
  return getMediaUrl(clean);
}

/**
 * Extracts thumbnail URL for video preview.
 */
export function getVideoThumbnail(url?: string): string | null {
  if (!url) return null;
  const clean = url.trim();
  const ytMatch = clean.match(
    /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]+)/i
  );
  if (ytMatch) {
    const vid = ytMatch[1].split("?")[0].split("&")[0];
    return `https://img.youtube.com/vi/${vid}/hqdefault.jpg`;
  }
  return null;
}

/**
 * Safely opens a video URL in the mobile device's media player / YouTube app / browser.
 */
export async function openVideoInPlayer(rawUrl?: string, title?: string): Promise<boolean> {
  const playableUrl = resolvePlayableVideoUrl(rawUrl);
  if (!playableUrl) {
    Alert.alert("Video Unavailable", "No valid video stream URL was found for this lecture.");
    return false;
  }

  try {
    const supported = await Linking.canOpenURL(playableUrl);
    if (supported || playableUrl.startsWith("http")) {
      await Linking.openURL(playableUrl);
      return true;
    } else {
      Alert.alert("Cannot Play Video", `Unable to open stream at: ${playableUrl}`);
      return false;
    }
  } catch (error: any) {
    // Fallback attempt to open anyway (some Android OS versions return false for canOpenURL on valid https)
    try {
      await Linking.openURL(playableUrl);
      return true;
    } catch (e: any) {
      Alert.alert(
        "Playback Error",
        `Could not launch video stream for "${title || "Lecture"}": ${e?.message || error?.message || "Unknown error"}`
      );
      return false;
    }
  }
}
