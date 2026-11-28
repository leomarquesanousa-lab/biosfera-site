export function claimPlayback(owner: object) {
  window.dispatchEvent(new CustomEvent('biosfera:playback', { detail: owner }));
}

export function onOtherPlayback(owner: object, stop: () => void) {
  const listener = (event: Event) => {
    if ((event as CustomEvent).detail !== owner) stop();
  };
  window.addEventListener('biosfera:playback', listener);
  return () => window.removeEventListener('biosfera:playback', listener);
}
