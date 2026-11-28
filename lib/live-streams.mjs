export function publicStreamUrl(value) {
  if (typeof value !== 'string' || value.length > 2000) return null;
  try {
    const url = new URL(value.trim());
    // Public playback endpoints must work without credentials or signed parameters.
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) return null;
    if (/^(www\.)?(voxhd|voxtvhd)\.com\.br$/i.test(url.hostname)
      && /^\/(streaming|login)(\/|$)/i.test(url.pathname)) return null;
    return url.href;
  } catch {
    return null;
  }
}
