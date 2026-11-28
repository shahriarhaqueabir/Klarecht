/**
 * Single source of truth for features included in the MVP showcase.
 * Chat and Guidance code remains on disk but is dormant.
 */
export const MVP_FLAGS = {
  chat: false,
  guidance: false,
} as const;

export type MvpFeature = keyof typeof MVP_FLAGS;

export function isMvpFeatureEnabled(feature: MvpFeature): boolean {
  return MVP_FLAGS[feature];
}

export function assertMvpFeatureEnabled(feature: MvpFeature): void {
  if (!isMvpFeatureEnabled(feature)) {
    throw new Error(`${feature} is disabled in the MVP showcase`);
  }
}
