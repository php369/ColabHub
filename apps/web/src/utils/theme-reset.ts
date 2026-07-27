// Force-light for public/auth routes is now handled centrally by
// PublicRouteThemeGuard.tsx (R21) — this file previously also exported
// resetToLightTheme/restoreThemeFromStorage for that purpose; both were
// dead-var/broken (earth-toned --tussock/--sycamore custom properties that
// don't exist in index.css) and are removed. Only the logout-time storage
// wipe remains, still used by authStore.ts.

export const clearThemeStorage = () => {
  localStorage.removeItem('theme-store');
  sessionStorage.removeItem('theme-store');
  localStorage.removeItem('srm_portal_theme');
};
