export const APP_STATE_STORE_NAMES = [
  'budget-storage',
  'category-storage',
  'credit-card-storage',
  'merchant-rule-storage',
  'onboarding-storage',
  'recurring-storage',
  'settings-storage',
  'transaction-storage',
] as const;

export type AppStateStoreName = (typeof APP_STATE_STORE_NAMES)[number];
