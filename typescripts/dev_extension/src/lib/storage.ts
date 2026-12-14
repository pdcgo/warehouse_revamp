// WHERE THE EXTENSION KEEPS THINGS — the settings, the session token, the tools' last picks.
//
// Inside the extension that is `chrome.storage.local`: it belongs to the extension alone (no web page can read it, unlike
// the web app's localStorage token) and survives the popup closing, which happens on every click outside it. Opened as a
// plain web page (the popup's index.html served by something else), there is no `chrome.storage`, and localStorage
// stands in so the screens still work.
const PREFIX = "pdc_dev.";

function chromeStorage(): chrome.storage.StorageArea | undefined {
  return typeof chrome !== "undefined" && chrome.storage?.local ? chrome.storage.local : undefined;
}

export async function readKey<T>(key: string): Promise<T | undefined> {
  const area = chromeStorage();
  const full = PREFIX + key;

  if (area) {
    const got = await area.get(full);
    return got[full] as T | undefined;
  }

  const raw = window.localStorage.getItem(full);
  return raw === null ? undefined : (JSON.parse(raw) as T);
}

export async function writeKey<T>(key: string, value: T): Promise<void> {
  const area = chromeStorage();
  const full = PREFIX + key;

  if (area) {
    await area.set({ [full]: value });
    return;
  }

  window.localStorage.setItem(full, JSON.stringify(value));
}

export async function removeKey(key: string): Promise<void> {
  const area = chromeStorage();
  const full = PREFIX + key;

  if (area) {
    await area.remove(full);
    return;
  }

  window.localStorage.removeItem(full);
}
