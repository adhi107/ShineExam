import { useState, useEffect, useRef } from "react";
import { AppState, AppStateStatus } from "react-native";

interface UseExamTimerProps {
  initialSeconds: number;
  isActive: boolean;
  onTimeExpired: () => void;
}

export const useExamTimer = ({
  initialSeconds,
  isActive,
  onTimeExpired,
}: UseExamTimerProps) => {
  const [secondsLeft, setSecondsLeft] = useState<number>(initialSeconds);
  const targetEndTimestampRef = useRef<number>(Date.now() + initialSeconds * 1000);
  const onTimeExpiredRef = useRef(onTimeExpired);
  onTimeExpiredRef.current = onTimeExpired;

  useEffect(() => {
    targetEndTimestampRef.current = Date.now() + initialSeconds * 1000;
    setSecondsLeft(initialSeconds);
  }, [initialSeconds]);

  useEffect(() => {
    if (!isActive) return;

    const interval = setInterval(() => {
      const remainingMs = targetEndTimestampRef.current - Date.now();
      const remainingSec = Math.max(0, Math.ceil(remainingMs / 1000));
      setSecondsLeft(remainingSec);

      if (remainingSec <= 0) {
        clearInterval(interval);
        onTimeExpiredRef.current();
      }
    }, 1000);

    // Wall-clock delta re-sync when app returns from background
    const subscription = AppState.addEventListener("change", (nextAppState: AppStateStatus) => {
      if (nextAppState === "active") {
        const remainingMs = targetEndTimestampRef.current - Date.now();
        const remainingSec = Math.max(0, Math.ceil(remainingMs / 1000));
        setSecondsLeft(remainingSec);
        if (remainingSec <= 0) {
          onTimeExpiredRef.current();
        }
      }
    });

    return () => {
      clearInterval(interval);
      subscription.remove();
    };
  }, [isActive]);

  const formattedTime = () => {
    const hours = Math.floor(secondsLeft / 3600);
    const minutes = Math.floor((secondsLeft % 3600) / 60);
    const seconds = secondsLeft % 60;

    const pad = (n: number) => (n < 10 ? `0${n}` : `${n}`);
    if (hours > 0) {
      return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
    }
    return `${pad(minutes)}:${pad(seconds)}`;
  };

  return {
    secondsLeft,
    formattedTime: formattedTime(),
    isLowTime: secondsLeft < 300, // less than 5 minutes remaining
    isWarning: secondsLeft < 600 && secondsLeft >= 300,
    isUrgent: secondsLeft < 300,
  };
};

export default useExamTimer;
