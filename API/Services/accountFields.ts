// Explicit opt-in for personalization. Preserve existing transactional alerts.
export const accountFields = {
  recommendations: { type: Boolean, default: false },
  personalizedAds: { type: Boolean, default: false },
  deliveryUpdates: { type: Boolean, default: true },
  preferencesUpdatedAt: Date,
} as const;
