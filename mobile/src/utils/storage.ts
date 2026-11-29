import AsyncStorage from "@react-native-async-storage/async-storage";
import { NativeModules } from "react-native";

const secureKeys = new Set(['shine_user_token', 'shine_security_session_id']);
function secureStorage() {
  const module = NativeModules.ShineSecureStorage;
  if (!module) throw new Error('Secure Android storage is unavailable. Rebuild the native application.');
  return module;
}

export enum StorageKeys {
  USER_ID = "shine_user_id",
  USER_ROLE = "shine_user_role",
  USER_TOKEN = "shine_user_token",
  TENANT_ID = "shine_tenant_id",
  ACTIVE_TENANT_ID = "shine_active_tenant_id",
  SECURITY_SESSION_ID = "shine_security_session_id",
  SUSPENDED_FLAG = "shine_account_permanently_blocked",
  TENANT_BRANDING = "shine_tenant_branding",
  OFFLINE_ANSWERS = "shine_offline_answers",
  THEME_PREF = "shine_theme_preference",
  EXAM_PROGRESS_PREFIX = "shine_exam_progress_",
}

// In-memory fallback cache
const memoryStorage = new Map<string, string>();

export const Storage = {
  async getItem<T = string>(key: string): Promise<T | null> {
    if (secureKeys.has(key)) {
      // Never restore legacy plaintext tokens from AsyncStorage.
      await AsyncStorage.removeItem(key);
      return await secureStorage().getItem(key) as T | null;
    }
    try {
      let val: string | null = null;
      if (AsyncStorage) {
        val = await AsyncStorage.getItem(key);
      }
      if (val === null) {
        val = memoryStorage.get(key) || null;
      }
      if (val === null) return null;
      try {
        return JSON.parse(val) as T;
      } catch {
        return val as unknown as T;
      }
    } catch {
      const memVal = memoryStorage.get(key) || null;
      if (!memVal) return null;
      try {
        return JSON.parse(memVal) as T;
      } catch {
        return memVal as unknown as T;
      }
    }
  },

  async setItem(key: string, value: any): Promise<void> {
    const strVal = typeof value === "string" ? value : JSON.stringify(value);
    if (secureKeys.has(key)) {
      await secureStorage().setItem(key, strVal);
      await AsyncStorage.removeItem(key);
      return;
    }
    memoryStorage.set(key, strVal);
    try {
      if (AsyncStorage) {
        await AsyncStorage.setItem(key, strVal);
      }
    } catch (e) {
      // Memory fallback holds the value
    }
  },

  async removeItem(key: string): Promise<void> {
    if (secureKeys.has(key)) {
      await AsyncStorage.removeItem(key);
      await secureStorage().removeItem(key);
      return;
    }
    memoryStorage.delete(key);
    try {
      if (AsyncStorage) {
        await AsyncStorage.removeItem(key);
      }
    } catch (e) {
      // Memory fallback updated
    }
  },

  async clear(): Promise<void> {
    for (const key of secureKeys) await secureStorage().removeItem(key);
    memoryStorage.clear();
    try {
      if (AsyncStorage) {
        await AsyncStorage.clear();
      }
    } catch (e) {
      // Memory cleared
    }
  },
};
