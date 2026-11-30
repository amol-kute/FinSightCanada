'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { Sidebar } from './Sidebar';
import { UploadDialog } from './UploadDialog';
import { UploadProvider, useUpload } from './UploadContext';
import { OnboardingWizard } from '@/components/onboarding/OnboardingWizard';
import { useOnboardingStore } from '@/lib/store/onboardingStore';
import {
  beginAppStorageHydration,
  getAppStorageHydrationError,
  getAppStorageHydrationStatus,
  subscribeToAppStorage,
} from '@/lib/store/appStateStorage';
import { rehydratePersistedStores } from '@/lib/store/persistedStores';

function PersistedStoreGate({ children }: { children: React.ReactNode }) {
  const status = useSyncExternalStore(
    subscribeToAppStorage,
    getAppStorageHydrationStatus,
    getAppStorageHydrationStatus,
  );

  const hydrateStores = () => {
    beginAppStorageHydration();
    rehydratePersistedStores();
  };

  useEffect(() => {
    hydrateStores();
    // Rehydration starts once on mount; retries are user initiated.
  }, []);

  if (status === 'error') {
    return (
      <div className="flex h-screen items-center justify-center p-8">
        <div className="max-w-lg space-y-4 text-center">
          <h1 className="text-xl font-semibold">Could not load saved data</h1>
          <p className="text-sm text-muted-foreground">
            {getAppStorageHydrationError()}
          </p>
          <button
            type="button"
            className="rounded-md bg-primary px-4 py-2 text-primary-foreground"
            onClick={hydrateStores}
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  if (status !== 'ready') {
    return (
      <div className="flex h-screen items-center justify-center text-sm text-muted-foreground">
        Loading saved data…
      </div>
    );
  }

  return children;
}

function AppLayoutInner({ children }: { children: React.ReactNode }) {
  const { isUploadOpen, closeUpload, isProcessing } = useUpload();
  const hasCompletedOnboarding = useOnboardingStore((state) => state.hasCompletedOnboarding);

  return (
    <div className="flex h-screen bg-background">
      <Sidebar />
      {children}
      <UploadDialog open={isUploadOpen} onOpenChange={closeUpload} isProcessing={isProcessing} />
      <OnboardingWizard open={!hasCompletedOnboarding} onOpenChange={() => {}} />
    </div>
  );
}

interface AppLayoutProps {
  children: React.ReactNode;
}

export function AppLayout({ children }: AppLayoutProps) {
  return (
    <UploadProvider>
      <PersistedStoreGate>
        <AppLayoutInner>{children}</AppLayoutInner>
      </PersistedStoreGate>
    </UploadProvider>
  );
}
