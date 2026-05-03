import { useState, useEffect } from 'react';

export function useVideoPlayer({ durations }: { durations: Record<string, number> }) {
  const [currentScene, setCurrentScene] = useState(0);
  const sceneKeys = Object.keys(durations);

  useEffect(() => {
    let timeoutId: ReturnType<typeof setTimeout>;
    let isFirstPass = true;

    if (window.startRecording) {
      window.startRecording();
    }

    const advanceScene = (index: number) => {
      setCurrentScene(index);
      
      const currentKey = sceneKeys[index];
      const duration = durations[currentKey];
      
      timeoutId = setTimeout(() => {
        const nextIndex = index + 1;
        if (nextIndex >= sceneKeys.length) {
          if (isFirstPass && window.stopRecording) {
            window.stopRecording();
            isFirstPass = false;
          }
          advanceScene(0); // loop
        } else {
          advanceScene(nextIndex);
        }
      }, duration);
    };

    advanceScene(0);

    return () => clearTimeout(timeoutId);
  }, [JSON.stringify(durations)]);

  return { currentScene };
}
