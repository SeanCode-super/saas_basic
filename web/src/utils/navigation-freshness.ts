const revisionKey = "sb-navigation-revision";

/** Only a change signal is shared. Each tab fetches menus using its own authenticated session. */
export function notifyNavigationChange() {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(revisionKey, String(Date.now()) + "-" + String(performance.now()));
  window.dispatchEvent(new Event(revisionKey));
}

export function observeNavigationChanges(onChange: () => void) {
  window.addEventListener(revisionKey, onChange);
  window.addEventListener("storage", (event) => {
    if (event.key === revisionKey) onChange();
    // Session changes must also discard opened customer/finance records belonging to the previous identity.
    if (event.key === "sb-access-token" || event.key === null) window.location.reload();
  });
}
