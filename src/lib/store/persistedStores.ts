import { useBudgetStore } from './budgetStore';
import { useCategoryStore } from './categoryStore';
import { useCreditCardStore } from './creditCardStore';
import { useMerchantRuleStore } from './merchantRuleStore';
import { useOnboardingStore } from './onboardingStore';
import { useRecurringStore } from './recurringStore';
import { useSettingsStore } from './settingsStore';
import { useTransactionStore } from './transactionStore';

export function rehydratePersistedStores(): void {
  useBudgetStore.persist.rehydrate();
  useCategoryStore.persist.rehydrate();
  useCreditCardStore.persist.rehydrate();
  useMerchantRuleStore.persist.rehydrate();
  useOnboardingStore.persist.rehydrate();
  useRecurringStore.persist.rehydrate();
  useSettingsStore.persist.rehydrate();
  useTransactionStore.persist.rehydrate();
}

export function resetPersistedStores(): void {
  useBudgetStore.setState({ budgets: [], currentBudget: null });
  useCategoryStore.setState({ categories: [] });
  useCreditCardStore.setState({ statements: [], isParsing: false });
  useMerchantRuleStore.setState({ rules: [] });
  useOnboardingStore.setState({
    hasCompletedOnboarding: false,
    currentStep: 1,
  });
  useRecurringStore.setState({
    recurringPayments: [],
    excludedMerchants: [],
    lastScanned: null,
    isScanning: false,
  });
  useSettingsStore.setState({
    currency: { code: 'INR', symbol: '₹', name: 'Indian Rupee' },
    dateFormat: 'auto',
    theme: 'light',
    llmProvider: 'ollama',
    llmServerUrl: 'http://localhost:11434',
    llmModel: null,
  });
  useTransactionStore.setState({
    transactions: [],
    selectedIds: [],
    isCategorizing: false,
    categorizeProgress: '',
  });
}
