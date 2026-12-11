export interface PlaybackClock {
  getTime: () => number;
  setTime: (timeSec: number) => void;
  subscribe: (listener: (timeSec: number) => void) => () => void;
}

export function createPlaybackClock(initialTime = 0): PlaybackClock {
  let currentTime = initialTime;
  const listeners = new Set<(timeSec: number) => void>();

  return {
    getTime: () => currentTime,
    setTime: (timeSec: number) => {
      currentTime = timeSec;
      for (const listener of listeners) {
        listener(timeSec);
      }
    },
    subscribe: (listener: (timeSec: number) => void) => {
      listeners.add(listener);
      listener(currentTime);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
