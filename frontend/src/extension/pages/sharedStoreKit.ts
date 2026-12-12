// ANOTHER PAGE OF THE EXTENSION WRITES THE SHARED STORE — for the stories of the pages that follow it (sharedStore.ts):
// the settings page following a panel's sign-in or team pick, a panel following the settings page's sign-out or a new
// server address. The browser tells every OTHER page of the extension with a `storage` event; a story has one page, so
// it writes the key and sends that event itself, as the browser would.

/** Another page set `key` to `value` (`null`: removed it): written here, and told as the browser tells it. */
export function anotherPageWrites(key: string, value: string | null): void {
  const oldValue = window.localStorage.getItem(key);

  if (value === null) {
    window.localStorage.removeItem(key);
  } else {
    window.localStorage.setItem(key, value);
  }

  window.dispatchEvent(new StorageEvent("storage", { key, oldValue, newValue: value, storageArea: window.localStorage }));
}

/** The same change, told for a tab's own sessionStorage — which another page never shares: nothing may follow it. */
export function anotherTabsSessionWrites(key: string, value: string): void {
  window.dispatchEvent(new StorageEvent("storage", { key, oldValue: null, newValue: value, storageArea: window.sessionStorage }));
}
