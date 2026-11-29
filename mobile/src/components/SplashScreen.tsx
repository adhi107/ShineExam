import React, { useEffect, useRef } from "react";
import {
  View,
  Text,
  StyleSheet,
  Animated,
  Easing,
  StatusBar,
  Dimensions,
} from "react-native";
import { useTenant } from "../context/TenantContext";

const { width, height } = Dimensions.get("window");

interface SplashScreenProps {
  onComplete?: () => void;
}

export const SplashScreen: React.FC<SplashScreenProps> = ({ onComplete }) => {
  const { theme, tenant } = useTenant();

  const logoScale = useRef(new Animated.Value(0)).current;
  const logoOpacity = useRef(new Animated.Value(0)).current;
  const textOpacity = useRef(new Animated.Value(0)).current;
  const taglineOpacity = useRef(new Animated.Value(0)).current;
  const dotsOpacity = useRef(new Animated.Value(0)).current;
  const screenOpacity = useRef(new Animated.Value(1)).current;

  const primaryColor = theme?.primaryColor || "#2563eb";

  useEffect(() => {
    Animated.sequence([
      Animated.parallel([
        Animated.spring(logoScale, {
          toValue: 1,
          tension: 70,
          friction: 8,
          useNativeDriver: true,
        }),
        Animated.timing(logoOpacity, {
          toValue: 1,
          duration: 400,
          useNativeDriver: true,
        }),
      ]),
      Animated.timing(textOpacity, {
        toValue: 1,
        duration: 400,
        delay: 100,
        useNativeDriver: true,
      }),
      Animated.timing(taglineOpacity, {
        toValue: 1,
        duration: 350,
        delay: 50,
        useNativeDriver: true,
      }),
      Animated.timing(dotsOpacity, {
        toValue: 1,
        duration: 300,
        delay: 100,
        useNativeDriver: true,
      }),
      Animated.delay(900),
      Animated.timing(screenOpacity, {
        toValue: 0,
        duration: 400,
        easing: Easing.ease,
        useNativeDriver: true,
      }),
    ]).start(() => {
      onComplete?.();
    });
  }, []);

  const brandName = tenant?.brandTitle || tenant?.name || "SHINE EXAM";

  return (
    <Animated.View style={[styles.container, { opacity: screenOpacity }]}>
      <StatusBar barStyle="light-content" backgroundColor="#090e1a" />
      <View style={[styles.bgCircle, styles.bgCircle1, { borderColor: primaryColor + "30" }]} />
      <View style={[styles.bgCircle, styles.bgCircle2, { borderColor: primaryColor + "20" }]} />
      <View style={styles.center}>
        <Animated.View
          style={[
            styles.logoBadge,
            {
              backgroundColor: primaryColor,
              opacity: logoOpacity,
              transform: [{ scale: logoScale }],
            },
          ]}
        >
          <Text style={styles.logoEmoji}>🎓</Text>
        </Animated.View>
        <Animated.Text style={[styles.brandName, { opacity: textOpacity }]}>
          {brandName}
        </Animated.Text>
        <Animated.Text style={[styles.tagline, { opacity: taglineOpacity }]}>
          Your Smart Examination Portal
        </Animated.Text>
        <Animated.View style={[styles.loadingDots, { opacity: dotsOpacity }]}>
          <View style={[styles.dot, { backgroundColor: primaryColor }]} />
          <View style={[styles.dot, { backgroundColor: primaryColor, opacity: 0.6 }]} />
          <View style={[styles.dot, { backgroundColor: primaryColor, opacity: 0.3 }]} />
        </Animated.View>
      </View>
      <Animated.Text style={[styles.footer, { opacity: taglineOpacity }]}>
        Powered by Shine Technologies
      </Animated.Text>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#090e1a",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 60,
  },
  bgCircle: {
    position: "absolute",
    borderRadius: 999,
    borderWidth: 1,
  },
  bgCircle1: {
    width: width * 0.7,
    height: width * 0.7,
    top: -width * 0.15,
    right: -width * 0.15,
  },
  bgCircle2: {
    width: width * 0.5,
    height: width * 0.5,
    bottom: height * 0.1,
    left: -width * 0.1,
  },
  center: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    gap: 20,
  },
  logoBadge: {
    width: 88,
    height: 88,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#2563eb",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.5,
    shadowRadius: 20,
    elevation: 12,
    marginBottom: 8,
  },
  logoEmoji: { fontSize: 42 },
  brandName: {
    fontSize: 28,
    fontWeight: "900",
    color: "#ffffff",
    letterSpacing: 2,
    textAlign: "center",
  },
  tagline: {
    fontSize: 14,
    fontWeight: "500",
    color: "#94a3b8",
    textAlign: "center",
    letterSpacing: 0.5,
  },
  loadingDots: {
    flexDirection: "row",
    gap: 8,
    marginTop: 24,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  footer: {
    fontSize: 12,
    color: "#475569",
    fontWeight: "500",
  },
});

export default SplashScreen;
