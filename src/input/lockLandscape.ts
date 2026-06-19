export async function requestLandscapeMode(): Promise<void> {
  const root = document.documentElement;
  type BrowserOrientationLock = 'any' | 'natural' | 'landscape' | 'portrait' | 'portrait-primary' | 'portrait-secondary' | 'landscape-primary' | 'landscape-secondary';

  try {
    if (!document.fullscreenElement && root.requestFullscreen) {
      await root.requestFullscreen();
    }
  } catch {
    // Some mobile browsers only allow fullscreen in specific install modes.
  }

  try {
    const orientation = screen.orientation as ScreenOrientation & {
      lock?: (orientation: BrowserOrientationLock) => Promise<void>;
    };
    await orientation.lock?.('landscape');
  } catch {
    // Browsers that cannot lock orientation still show the rotate prompt.
  }
}
