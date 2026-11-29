import { useEffect, useRef } from "react";
import { AppState, AppStateStatus } from "react-native";

interface UseInactivityLogoutProps {
  isLoggedIn: boolean;
  onLogout: () => void;
  isExamActive?: boolean;
  timeoutMinutes?: number;
}

export const useInactivityLogout = ({
  isLoggedIn,
  onLogout,
  isExamActive = false,
  timeoutMinutes = 30,
}: UseInactivityLogoutProps) => {
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const backgroundTimeRef = useRef<number | null>(null);

  const resetTimer = () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
    }
    if (!isLoggedIn || isExamActive) return;

    timerRef.current = setTimeout(() => {
      onLogout();
    }, timeoutMinutes * 60 * 1000);
  };

  useEffect(() => {
    resetTimer();

    const subscription = AppState.addEventListener("change", (nextAppState: AppStateStatus) => {
      if (nextAppState === "background" || nextAppState === "inactive") {
        backgroundTimeRef.current = Date.now();
      } else if (nextAppState === "active") {
        if (backgroundTimeRef.current && !isExamActive && isLoggedIn) {
          const elapsedMinutes = (Date.now() - backgroundTimeRef.current) / (1000 * 60);
          if (elapsedMinutes >= timeoutMinutes) {
            onLogout();
            return;
          }
        }
        resetTimer();
      }
    });

    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
      subscription.remove();
    };
  }, [isLoggedIn, isExamActive, timeoutMinutes]);

  return { resetTimer };
};
