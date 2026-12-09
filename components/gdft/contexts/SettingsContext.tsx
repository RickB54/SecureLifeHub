import React, { createContext, useState, useContext, ReactNode, useEffect } from 'react';
import { useAuth } from '@/components/auth-provider';
import { getUserLocalItem, setUserLocalItem } from '@/lib/user-storage';

export type UnitSystem = 'imperial' | 'metric';

interface TestOverrides {
  caloriesBurned: number | null;
  duration: number | null;
  steps: number | null;
}

interface SettingsContextType {
  timerSound: boolean;
  setTimerSound: (enabled: boolean) => void;
  timerVibration: boolean;
  setTimerVibration: (enabled: boolean) => void;
  notificationSound: boolean;
  setNotificationSound: (enabled: boolean) => void;
  notificationVibration: boolean;
  setNotificationVibration: (enabled: boolean) => void;
  defaultRestTime: number;
  setDefaultRestTime: (seconds: number) => void;
  unitSystem: UnitSystem;
  setUnitSystem: (system: UnitSystem) => void;
  toggleUnitSystem: () => void;
  testingModeEnabled: boolean;
  setTestingModeEnabled: (enabled: boolean) => void;
  testOverrides: TestOverrides;
  setTestOverrides: (overrides: TestOverrides) => void;
  clearAllOverrides: () => void;
  voiceLoggingEnabled: boolean;
  setVoiceLoggingEnabled: (enabled: boolean) => void;
  showScrollToTopButton: boolean;
  setShowScrollToTopButton: (enabled: boolean) => void;
  stickyExerciseSummary: boolean;
  setStickyExerciseSummary: (enabled: boolean) => void;
}

const SettingsContext = createContext<SettingsContextType | undefined>(undefined);

export const SettingsProvider = ({ children }: { children: ReactNode }) => {
  const { user } = useAuth();
  const uid = user?.id ?? null;

  const [unitSystem, setUnitSystemState] = useState<UnitSystem>('imperial');
  const [timerSound, setTimerSoundState] = useState<boolean>(true);
  const [timerVibration, setTimerVibrationState] = useState<boolean>(true);
  const [notificationSound, setNotificationSoundState] = useState<boolean>(true);
  const [notificationVibration, setNotificationVibrationState] = useState<boolean>(true);
  const [defaultRestTime, setDefaultRestTimeState] = useState<number>(60);
  const [testingModeEnabled, setTestingModeEnabledState] = useState<boolean>(false);
  const [testOverrides, setTestOverridesState] = useState<TestOverrides>({
    caloriesBurned: null,
    duration: null,
    steps: null
  });
  const [voiceLoggingEnabled, setVoiceLoggingEnabledState] = useState<boolean>(false);
  const [showScrollToTopButton, setShowScrollToTopButtonState] = useState<boolean>(true);
  const [stickyExerciseSummary, setStickyExerciseSummaryState] = useState<boolean>(true);

  // Load user-scoped GDFT settings whenever signed-in user changes
  useEffect(() => {
    if (!uid) {
      setUnitSystemState('imperial');
      setTimerSoundState(true);
      setTimerVibrationState(true);
      setNotificationSoundState(true);
      setNotificationVibrationState(true);
      setDefaultRestTimeState(60);
      setTestingModeEnabledState(false);
      setTestOverridesState({ caloriesBurned: null, duration: null, steps: null });
      setVoiceLoggingEnabledState(false);
      setShowScrollToTopButtonState(true);
      setStickyExerciseSummaryState(true);
      return;
    }
    setUnitSystemState((getUserLocalItem(uid, 'gdft_unitSystem') as UnitSystem) || 'imperial');
    setTimerSoundState(getUserLocalItem(uid, 'gdft_timerSound') !== 'false');
    setTimerVibrationState(getUserLocalItem(uid, 'gdft_timerVibration') !== 'false');
    setNotificationSoundState(getUserLocalItem(uid, 'gdft_notificationSound') !== 'false');
    setNotificationVibrationState(getUserLocalItem(uid, 'gdft_notificationVibration') !== 'false');
    const rest = getUserLocalItem(uid, 'gdft_defaultRestTime');
    setDefaultRestTimeState(rest ? parseInt(rest, 10) : 60);
    setTestingModeEnabledState(getUserLocalItem(uid, 'gdft_testingModeEnabled') === 'true');
    const ov = getUserLocalItem(uid, 'gdft_testOverrides');
    try {
      setTestOverridesState(ov ? JSON.parse(ov) : { caloriesBurned: null, duration: null, steps: null });
    } catch {
      setTestOverridesState({ caloriesBurned: null, duration: null, steps: null });
    }
    setVoiceLoggingEnabledState(getUserLocalItem(uid, 'gdft_voiceLoggingEnabled') === 'true');
    setShowScrollToTopButtonState(getUserLocalItem(uid, 'gdft_showScrollToTopButton') !== 'false');
    setStickyExerciseSummaryState(getUserLocalItem(uid, 'gdft_stickyExerciseSummary') !== 'false');
  }, [uid]);

  useEffect(() => {
    if (uid) setUserLocalItem(uid, 'gdft_unitSystem', unitSystem);
  }, [uid, unitSystem]);

  useEffect(() => {
    if (uid) setUserLocalItem(uid, 'gdft_timerSound', timerSound.toString());
  }, [uid, timerSound]);

  useEffect(() => {
    if (uid) setUserLocalItem(uid, 'gdft_timerVibration', timerVibration.toString());
  }, [uid, timerVibration]);

  useEffect(() => {
    if (uid) setUserLocalItem(uid, 'gdft_notificationSound', notificationSound.toString());
  }, [uid, notificationSound]);

  useEffect(() => {
    if (uid) setUserLocalItem(uid, 'gdft_notificationVibration', notificationVibration.toString());
  }, [uid, notificationVibration]);

  useEffect(() => {
    if (uid) setUserLocalItem(uid, 'gdft_defaultRestTime', defaultRestTime.toString());
  }, [uid, defaultRestTime]);

  useEffect(() => {
    if (uid) setUserLocalItem(uid, 'gdft_testingModeEnabled', testingModeEnabled.toString());
  }, [uid, testingModeEnabled]);

  useEffect(() => {
    if (uid) setUserLocalItem(uid, 'gdft_testOverrides', JSON.stringify(testOverrides));
  }, [uid, testOverrides]);

  useEffect(() => {
    if (uid) setUserLocalItem(uid, 'gdft_voiceLoggingEnabled', voiceLoggingEnabled.toString());
  }, [uid, voiceLoggingEnabled]);

  useEffect(() => {
    if (uid) setUserLocalItem(uid, 'gdft_showScrollToTopButton', showScrollToTopButton.toString());
  }, [uid, showScrollToTopButton]);

  useEffect(() => {
    if (uid) setUserLocalItem(uid, 'gdft_stickyExerciseSummary', stickyExerciseSummary.toString());
  }, [uid, stickyExerciseSummary]);

  const setUnitSystem = (system: UnitSystem) => {
    setUnitSystemState(system);
  };

  const toggleUnitSystem = () => {
    setUnitSystemState((prev) => {
      const newUnit = prev === 'metric' ? 'imperial' : 'metric';
      console.log('SettingsProvider: Toggled to', newUnit);
      return newUnit;
    });
  };

  const setTimerSound = (enabled: boolean) => {
    setTimerSoundState(enabled);
  };

  const setTimerVibration = (enabled: boolean) => {
    setTimerVibrationState(enabled);
  };

  const setNotificationSound = (enabled: boolean) => {
    setNotificationSoundState(enabled);
  };

  const setNotificationVibration = (enabled: boolean) => {
    setNotificationVibrationState(enabled);
  };

  const setDefaultRestTime = (seconds: number) => {
    setDefaultRestTimeState(seconds);
  };

  const setVoiceLoggingEnabled = (enabled: boolean) => {
    setVoiceLoggingEnabledState(enabled);
  };

  const setShowScrollToTopButton = (enabled: boolean) => {
    setShowScrollToTopButtonState(enabled);
  };

  const setStickyExerciseSummary = (enabled: boolean) => {
    setStickyExerciseSummaryState(enabled);
  };

  const setTestingModeEnabled = (enabled: boolean) => {
    setTestingModeEnabledState(enabled);
  };

  const setTestOverrides = (overrides: TestOverrides) => {
    setTestOverridesState(overrides);
  };

  const clearAllOverrides = () => {
    const clearedOverrides = {
      caloriesBurned: null,
      duration: null,
      steps: null
    };
    setTestOverridesState(clearedOverrides);
  };

  return (
    <SettingsContext.Provider value={{ 
      unitSystem, 
      setUnitSystem, 
      toggleUnitSystem,
      timerSound,
      setTimerSound,
      timerVibration,
      setTimerVibration,
      notificationSound,
      setNotificationSound,
      notificationVibration,
      setNotificationVibration,
      defaultRestTime,
      setDefaultRestTime,
      testingModeEnabled,
      setTestingModeEnabled,
      testOverrides,
      setTestOverrides,
      clearAllOverrides,
      voiceLoggingEnabled,
      setVoiceLoggingEnabled,
      showScrollToTopButton,
      setShowScrollToTopButton,
      stickyExerciseSummary,
      setStickyExerciseSummary
    }}>
      {children}
    </SettingsContext.Provider>
  );
};

export const useSettings = () => {
  const context = useContext(SettingsContext);
  if (context === undefined) {
    throw new Error('useSettings must be used within a SettingsProvider');
  }
  return context;
};