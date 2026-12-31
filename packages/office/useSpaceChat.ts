import { useEffect, useEffectEvent } from 'react';

// Each view resolves the employee at the walker's actual position, not the
// requested destination. Return no action for an empty desk or an absent employee.
export function useSpaceChat(quiet: boolean, nearby: () => (() => void) | undefined) {
  const keyDown = useEffectEvent((e: KeyboardEvent) => {
    if (
      (e.code !== 'Space' && e.key !== ' ') ||
      e.defaultPrevented ||
      e.repeat ||
      e.isComposing ||
      e.keyCode === 229 ||
      e.metaKey ||
      e.ctrlKey ||
      e.altKey ||
      e.shiftKey ||
      quiet ||
      document.hidden ||
      document.querySelector('dialog[open],[aria-modal=true]') ||
      // A direct chat is non-modal. Walking returns focus to the floor;
      // protect only events that originate inside the conversation itself.
      (e.target instanceof Element &&
        e.target.closest(
          '[data-studio-chat-open],input,textarea,select,button,a,summary,[contenteditable],[role=button],[role=textbox],[role=menu],[role=listbox],[role=tree],[role=tablist]',
        ))
    )
      return;
    const chat = nearby();
    if (!chat) return;
    e.preventDefault();
    chat();
  });
  useEffect(() => {
    window.addEventListener('keydown', keyDown);
    return () => window.removeEventListener('keydown', keyDown);
  }, []);
}
