/** "oklch(51% 0.19 262)" -> "oklch(51% 0.19 262 / 0.12)" */
export function withAlpha(color: string, alpha: number): string {
  return color.replace(/\)$/, ` / ${alpha})`);
}
