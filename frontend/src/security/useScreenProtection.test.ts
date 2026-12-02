import { act, renderHook } from '@testing-library/react';
import { useScreenProtection } from './useScreenProtection';

afterEach(() => jest.restoreAllMocks());

test('refresh, focus changes and synthetic screenshot keys never report a capture', () => {
  jest.spyOn(document, 'hasFocus').mockReturnValue(true);
  const onPrintScreenAttempt = jest.fn();
  const onScreenShareStart = jest.fn();
  renderHook(() => useScreenProtection({ onPrintScreenAttempt, onScreenShareStart }));
  act(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'F5' }));
    window.dispatchEvent(new Event('focus'));
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'PrintScreen', code: 'PrintScreen' }));
  });
  expect(onPrintScreenAttempt).not.toHaveBeenCalled();
  expect(onScreenShareStart).not.toHaveBeenCalled();
});

test('a live display track is reported once and camera tracks are ignored', async () => {
  jest.spyOn(document, 'hasFocus').mockReturnValue(true);
  const originalMediaDevices = Object.getOwnPropertyDescriptor(navigator, 'mediaDevices');
  const camera = { getSettings: () => ({}), readyState: 'live' };
  const display = {
    getSettings: () => ({ displaySurface: 'browser' }),
    readyState: 'live',
    addEventListener: jest.fn(),
    stop: jest.fn(),
  };
  const cameraStream = { getVideoTracks: () => [camera] };
  const displayStream = { getVideoTracks: () => [display], getTracks: () => [display] };
  const getDisplayMedia = jest.fn().mockResolvedValueOnce(cameraStream).mockResolvedValue(displayStream);
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getDisplayMedia } });
  const onScreenShareStart = jest.fn();
  const { unmount } = renderHook(() => useScreenProtection({ onScreenShareStart }));
  try {
    await act(async () => { await navigator.mediaDevices.getDisplayMedia(); });
    expect(onScreenShareStart).not.toHaveBeenCalled();
    await act(async () => {
      await navigator.mediaDevices.getDisplayMedia();
      await navigator.mediaDevices.getDisplayMedia();
    });
    expect(onScreenShareStart).toHaveBeenCalledTimes(1);
  } finally {
    unmount();
    if (originalMediaDevices) Object.defineProperty(navigator, 'mediaDevices', originalMediaDevices);
    else Reflect.deleteProperty(navigator, 'mediaDevices');
  }
});
