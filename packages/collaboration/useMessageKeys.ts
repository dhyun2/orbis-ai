import { useRef, type KeyboardEvent } from 'react';

// Korean composition can end before the browser's final keydown. In that
// case Blink reports 229 even though isComposing has already become false.
export function useMessageKeys(send: () => void) {
  const composing = useRef(false);
  const reset = () => {
    composing.current = false;
  };
  return {
    composing,
    bindings: {
      onCompositionStart: () => {
        composing.current = true;
      },
      onCompositionEnd: reset,
      onBlur: reset,
      onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
        if (
          event.defaultPrevented ||
          event.key !== 'Enter' ||
          event.shiftKey ||
          event.nativeEvent.isComposing ||
          event.nativeEvent.keyCode === 229 ||
          composing.current
        )
          return;
        event.preventDefault();
        if (!event.repeat) send();
      },
    },
  };
}
