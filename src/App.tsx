import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Crown, Loader2, LogOut, ShieldCheck } from 'lucide-react';
import { AccountAuthView } from './components/AccountAuthView';
import { BottomNav } from './components/BottomNav';
import { SoilWavesBackdrop } from './components/BrandLogo';
import { DatabaseConfigModal } from './components/DatabaseConfigModal';
import { DatabaseView } from './components/DatabaseView';
import { GalleryView } from './components/GalleryView';
import { HomeView } from './components/HomeView';
import { InfoDetailView } from './components/InfoDetailView';
import { OfflineIndicator } from './components/OfflineIndicator';
import { ScanView } from './components/ScanView';
import { SpeciesDetailView } from './components/SpeciesDetailView';
import {
  ARBORETUM_CATALOG,
  DEFAULT_ARBORETUM_WHATSAPP,
  DEFAULT_DATABASE_SOURCES,
} from './data/arboretumCatalog';
import { INFO_TOPICS } from './data/infoTopics';
import { getSpeciesCoverCandidates } from './data/officialSpeciesCovers';
import type {
  AccountWorkspaceData,
  ActiveTab,
  AuthAccountInfo,
  AuthStatusResponse,
  DatabaseSourceConfig,
  DatabaseSpeciesItem,
  GalleryEntry,
  InfoTopic,
  PersonalSpeciesItem,
  SpeciesRecord,
} from './types/species';
import {
  loadAppNavigation,
  loadFixedDeviceSession,
  saveAppNavigation,
  saveFixedDeviceSession,
} from './utils/sessionPersistence';

interface ActiveSpeciesSelection {
  species: SpeciesRecord;
  capturedImage?: string;
  singleImageOnly?: boolean;
}

function mapOfficialItemToSpeciesRecord(item: DatabaseSpeciesItem): SpeciesRecord {
  return {
    id: item.id,
    scientificName: item.scientificName,
    popularName: item.popularName,
    family: item.family,
    genus: item.genus,
    plantType: item.plantType,
    origin: item.origin,
    environment: item.environment,
    reproduction: item.reproduction,
    height: item.height,
    leaves: item.leaves,
    flowers: item.flowers,
    flowering: item.flowering,
    fruits: item.fruits,
    seeds: item.seeds,
    seedTable: item.seedTable,
    images: getSpeciesCoverCandidates(
      item.id,
      item.scientificName,
      item.plates.map((p) => p.url)
    ),
    databaseSource: `${item.pdfFile} · Banco de Dados Oficial`,
    foundInArboretum: true,
    expandedToHerbaria: false,
  };
}

function mapPersonalItemToSpeciesRecord(
  item: PersonalSpeciesItem,
  accountDisplayName: string
): SpeciesRecord {
  return {
    id: item.id,
    scientificName: item.scientificName,
    popularName: item.popularName,
    family: item.family,
    genus: item.genus,
    plantType: item.plantType,
    origin: item.origin,
    environment: item.environment,
    reproduction: item.reproduction,
    height: item.height,
    leaves: item.leaves,
    flowers: item.flowers,
    flowering: item.flowering,
    fruits: item.fruits,
    seeds: item.seeds,
    seedTable: item.seedTable,
    images: item.plates.map((p) => p.url),
    databaseSource: `Banco de Dados Pessoal (${accountDisplayName})`,
    foundInArboretum: true,
    expandedToHerbaria: false,
    isCustom: true,
  };
}

export default function App() {
  // Synchronous hydration directly from localStorage BEFORE first render (zero empty-array overwrites)
  const initialSessionRef = useRef(loadFixedDeviceSession());
  const initialSession = initialSessionRef.current;
  const initialNavRef = useRef(
    initialSession ? loadAppNavigation(initialSession.account.accountId) : null
  );
  const initialNav = initialNavRef.current;

  const [authLoading, setAuthLoading] = useState(!initialSession);
  const [authToken, setAuthToken] = useState<string | null>(() => initialSession?.token ?? null);
  const [authAccount, setAuthAccount] = useState<AuthAccountInfo | null>(
    () => initialSession?.account ?? null
  );
  const [isSwitchingAccount, setIsSwitchingAccount] = useState(false);
  const [ownerEmail, setOwnerEmail] = useState('magicbotslg@gmail.com');
  const [ownerConfigured, setOwnerConfigured] = useState(false);
  const [ownerManagedByEnv, setOwnerManagedByEnv] = useState(false);

  // Navigation & UI state (hydrated per account so returning from another mobile app resumes exact screen)
  const [activeTab, setActiveTab] = useState<ActiveTab>(() => initialNav?.activeTab ?? 'home');
  const [selectedTopic, setSelectedTopic] = useState<InfoTopic | null>(() =>
    initialNav?.selectedTopicId
      ? INFO_TOPICS.find((t) => t.id === initialNav.selectedTopicId) ?? null
      : null
  );
  const [selectedSpecies, setSelectedSpecies] = useState<ActiveSpeciesSelection | null>(
    () => initialNav?.selectedSpecies ?? null
  );
  const [showDbModal, setShowDbModal] = useState(() => Boolean(initialNav?.showDbModal));
  const hasRestoredScrollRef = useRef(false);
  const isFirstNavEffectRef = useRef(true);

  const authAccountId = authAccount?.accountId ?? null;
  const activeAccountIdRef = useRef<string | null>(authAccountId);
  const activeAuthTokenRef = useRef<string | null>(authToken);
  const handledRequestIdsRef = useRef<Set<string>>(new Set());
  activeAccountIdRef.current = authAccountId;
  activeAuthTokenRef.current = authToken;

  // Official database (read-only for common users, owner-editable)
  const [databaseItems, setDatabaseItems] = useState<DatabaseSpeciesItem[]>([]);

  // Isolated per-account workspace ("Caixa Individual") loaded strictly from authenticated API
  const [personalSpecies, setPersonalSpecies] = useState<PersonalSpeciesItem[]>([]);
  const [gallery, setGallery] = useState<GalleryEntry[]>([]);
  const [databaseSources, setDatabaseSources] = useState<DatabaseSourceConfig[]>(
    DEFAULT_DATABASE_SOURCES
  );
  const [arboretumWhatsApp, setArboretumWhatsApp] = useState<string>(
    DEFAULT_ARBORETUM_WHATSAPP
  );

  const persistCurrentNavigation = useCallback(
    (scrollOverride?: number) => {
      if (!authAccountId) return;
      const scrollY =
        typeof scrollOverride === 'number'
          ? scrollOverride
          : typeof window !== 'undefined'
            ? window.scrollY
            : 0;
      saveAppNavigation(authAccountId, {
        activeTab,
        selectedTopicId: selectedTopic?.id ?? null,
        selectedSpecies,
        showDbModal,
        scrollY,
      });
    },
    [authAccountId, activeTab, selectedTopic, selectedSpecies, showDbModal]
  );

  useEffect(() => {
    persistCurrentNavigation();
  }, [persistCurrentNavigation]);

  useEffect(() => {
    if (!authAccountId) return;
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        persistCurrentNavigation();
      }
    };
    const handlePageHide = () => {
      persistCurrentNavigation();
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, [authAccountId, persistCurrentNavigation]);

  const refreshAuthStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/status', {
        headers: authToken
          ? { Accept: 'application/json', Authorization: `Bearer ${authToken}` }
          : { Accept: 'application/json' },
      });
      if (!res.ok) return;
      const data = (await res.json()) as AuthStatusResponse;
      setOwnerEmail(data.ownerEmail || 'magicbotslg@gmail.com');
      setOwnerConfigured(Boolean(data.ownerConfigured));
      setOwnerManagedByEnv(Boolean(data.ownerManagedByEnv));

      // Never trigger automatic logout if server returns authenticated: false or restarts.
      // Only enrich active account metadata when confirmed; account changes happen exclusively via "Trocar de conta".
      if (authToken && data.authenticated && data.account) {
        const confirmed = data.account;
        setAuthAccount((prev) => {
          if (
            prev &&
            prev.accountId === confirmed.accountId &&
            prev.username === confirmed.username &&
            prev.displayName === confirmed.displayName &&
            prev.role === confirmed.role &&
            prev.createdAt === confirmed.createdAt
          ) {
            return prev;
          }
          return confirmed;
        });
        saveFixedDeviceSession(confirmed, authToken);
      }
    } catch {
      // Never log out or switch accounts if temporarily offline or switching mobile apps
    } finally {
      setAuthLoading(false);
    }
  }, [authToken]);

  useEffect(() => {
    void refreshAuthStatus();
  }, [refreshAuthStatus]);

  const refreshOfficialDatabase = useCallback(async () => {
    try {
      const res = await fetch('/api/database', { headers: { Accept: 'application/json' } });
      if (!res.ok) return;
      const data = (await res.json()) as { species?: DatabaseSpeciesItem[] };
      if (Array.isArray(data.species)) {
        setDatabaseItems(data.species);
      }
    } catch {
      // Keep last known official snapshot if offline
    }
  }, []);

  const refreshAccountWorkspace = useCallback(
    async (tokenOverride?: string | null, expectedAccountId?: string | null) => {
      const activeToken = tokenOverride ?? authToken;
      const targetAccountId = expectedAccountId ?? activeAccountIdRef.current;
      if (!activeToken || !targetAccountId) return;
      try {
        const res = await fetch('/api/account/workspace', {
          headers: {
            Accept: 'application/json',
            Authorization: `Bearer ${activeToken}`,
          },
        });
        // Block automatic logout even on 401/server restart; user stays logged in until clicking "Trocar de conta"
        if (!res.ok) return;
        const data = (await res.json()) as AccountWorkspaceData & { userId?: string };
        // Guard against race condition if the user switched accounts while this fetch was in flight
        if (
          activeAccountIdRef.current !== targetAccountId ||
          activeAuthTokenRef.current !== activeToken ||
          (data.userId && data.userId !== targetAccountId) ||
          (data.account?.accountId && data.account.accountId !== targetAccountId)
        ) {
          return;
        }
        setPersonalSpecies(Array.isArray(data.personalSpecies) ? data.personalSpecies : []);
        setGallery(Array.isArray(data.gallery) ? data.gallery : []);
        setDatabaseSources(
          Array.isArray(data.databaseSources) && data.databaseSources.length > 0
            ? data.databaseSources
            : DEFAULT_DATABASE_SOURCES
        );
        setArboretumWhatsApp(data.arboretumWhatsApp || DEFAULT_ARBORETUM_WHATSAPP);
      } catch {
        // Keep last known account workspace if temporarily offline
      }
    },
    [authToken]
  );

  useEffect(() => {
    if (authAccountId && authToken) {
      void refreshOfficialDatabase();
      void refreshAccountWorkspace(authToken, authAccountId);
    }
  }, [authAccountId, authToken, refreshOfficialDatabase, refreshAccountWorkspace]);

  // Only switches the fixed device account when the user explicitly completes login/register via "Trocar de conta"
  const handleAuthenticated = useCallback(
    (account: AuthAccountInfo, token: string) => {
      const previousToken = authToken;
      const previousAccountId = authAccountId;

      // Persist active fixed session permanently in localStorage
      saveFixedDeviceSession(account, token);

      // Revoke previous session token in background when explicitly changing to another session
      if (previousToken && previousToken !== token) {
        void fetch('/api/auth/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${previousToken}` },
        }).catch(() => {
          // Ignore network failure while revoking previous token
        });
      }

      // Restore the newly signed-in account's own saved navigation state (isolated per accountId)
      const savedNav =
        previousAccountId !== account.accountId
          ? loadAppNavigation(account.accountId)
          : null;

      setSelectedSpecies(savedNav?.selectedSpecies ?? null);
      setSelectedTopic(
        savedNav?.selectedTopicId
          ? INFO_TOPICS.find((t) => t.id === savedNav.selectedTopicId) ?? null
          : null
      );
      setActiveTab(savedNav?.activeTab ?? 'home');
      setShowDbModal(Boolean(savedNav?.showDbModal));
      setPersonalSpecies([]);
      setGallery([]);
      setDatabaseSources(DEFAULT_DATABASE_SOURCES);
      setArboretumWhatsApp(DEFAULT_ARBORETUM_WHATSAPP);
      setAuthToken(token);
      setAuthAccount(account);
      setIsSwitchingAccount(false);
    },
    [authToken, authAccountId]
  );

  // Manual trigger: opens account switcher EXCLUSIVELY on explicit click of "Trocar de conta"
  const handleOpenAccountSwitcher = useCallback(() => {
    persistCurrentNavigation();
    setIsSwitchingAccount(true);
    void refreshAuthStatus();
  }, [persistCurrentNavigation, refreshAuthStatus]);

  // Search catalog combines Official Database + THIS signed-in account's Personal Database only
  const authDisplayName = authAccount?.displayName || 'Minha conta';
  const fullCatalog = useMemo(() => {
    const officialMapped = databaseItems.map(mapOfficialItemToSpeciesRecord);
    const personalMapped = personalSpecies.map((sp) =>
      mapPersonalItemToSpeciesRecord(sp, authDisplayName)
    );
    return [...personalMapped, ...officialMapped, ...ARBORETUM_CATALOG];
  }, [databaseItems, personalSpecies, authDisplayName]);

  const enabledDatabaseNames = useMemo(
    () => databaseSources.filter((s) => s.enabled).map((s) => s.name),
    [databaseSources]
  );

  // Restore saved scroll position once on reload/app resume; scroll to top only on explicit navigation
  useEffect(() => {
    if (isFirstNavEffectRef.current) {
      isFirstNavEffectRef.current = false;
      if (!hasRestoredScrollRef.current && initialNav?.scrollY && initialNav.scrollY > 0) {
        hasRestoredScrollRef.current = true;
        window.requestAnimationFrame(() => {
          try {
            window.scrollTo(0, initialNav.scrollY || 0);
          } catch {
            // Ignore scroll errors
          }
        });
      }
      return;
    }
    try {
      window.scrollTo(0, 0);
    } catch {
      // Ignore scroll errors in restricted mobile WebViews
    }
  }, [activeTab, selectedTopic, selectedSpecies, initialNav]);

  const handleSelectTab = useCallback((tab: ActiveTab) => {
    setSelectedTopic(null);
    setSelectedSpecies(null);
    setActiveTab(tab);
  }, []);

  // Visualização informativa a partir do Início — NÃO registra na Minha Galeria
  const handleSelectSpeciesFromHome = (species: SpeciesRecord) => {
    setSelectedSpecies({ species, singleImageOnly: false });
  };

  // Identificação concluída com imagem enviada — salva exclusivamente na Minha Galeria desta conta
  const handleSpeciesIdentified = (
    species: SpeciesRecord,
    capturedImage: string,
    originAccountId: string,
    originRequestId: string
  ) => {
    const currentAccountId = activeAccountIdRef.current;
    const currentToken = activeAuthTokenRef.current;

    // Discard immediately if the active account changed while the AI request was processing
    if (!currentAccountId || originAccountId !== currentAccountId) {
      return;
    }
    if (originRequestId && handledRequestIdsRef.current.has(originRequestId)) {
      return;
    }
    if (originRequestId) {
      handledRequestIdsRef.current.add(originRequestId);
      if (handledRequestIdsRef.current.size > 60) {
        const firstKey = handledRequestIdsRef.current.values().next().value;
        if (firstKey) handledRequestIdsRef.current.delete(firstKey);
      }
    }

    const singleImageSpecies: SpeciesRecord = {
      ...species,
      images: [capturedImage],
    };

    setSelectedSpecies({
      species: singleImageSpecies,
      capturedImage,
      singleImageOnly: true,
    });

    if (!currentToken || !capturedImage) return;

    void fetch('/api/account/gallery', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${currentToken}`,
      },
      body: JSON.stringify({
        userId: originAccountId,
        requestId: originRequestId,
        species: singleImageSpecies,
        capturedImage,
        materialType: species.materialType || 'Semente',
      }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { entry?: GalleryEntry; userId?: string; requestId?: string } | null) => {
        // Never mutate gallery state if the account switched or requestId mismatched before persistence completed
        if (
          activeAccountIdRef.current !== originAccountId ||
          (data?.userId && data.userId !== originAccountId) ||
          (data?.requestId && originRequestId && data.requestId !== originRequestId)
        ) {
          return;
        }
        if (data?.entry) {
          setGallery((prev) => {
            const sciKey = species.scientificName.trim().toLowerCase();
            const withoutDup = prev.filter(
              (item) => item.species.scientificName.trim().toLowerCase() !== sciKey
            );
            return [data.entry!, ...withoutDup];
          });
        }
      })
      .catch(() => {
        // Silent retry available on next refresh
      });
  };

  const handleOpenGalleryEntry = (entry: GalleryEntry) => {
    setSelectedSpecies({
      species: entry.species,
      capturedImage: entry.capturedImage,
      singleImageOnly: true,
    });
  };

  const handleRemoveGalleryEntry = (entryId: string) => {
    const originAccountId = activeAccountIdRef.current;
    const originToken = activeAuthTokenRef.current;
    if (!originToken || !originAccountId) return;
    setGallery((prev) => prev.filter((item) => item.entryId !== entryId));
    void fetch(`/api/account/gallery/${encodeURIComponent(entryId)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${originToken}` },
    }).catch(() => {
      if (activeAccountIdRef.current === originAccountId) {
        void refreshAccountWorkspace(originToken, originAccountId);
      }
    });
  };

  const persistAccountSettings = (
    nextSources?: DatabaseSourceConfig[],
    nextWhatsApp?: string
  ) => {
    const originToken = activeAuthTokenRef.current;
    if (!originToken) return;
    void fetch('/api/account/settings', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${originToken}`,
      },
      body: JSON.stringify({
        ...(nextSources ? { databaseSources: nextSources } : {}),
        ...(nextWhatsApp ? { arboretumWhatsApp: nextWhatsApp } : {}),
      }),
    }).catch(() => {
      // Keep local state
    });
  };

  const handleToggleDatabaseSource = (sourceId: string) => {
    setDatabaseSources((prev) => {
      const next = prev.map((src) =>
        src.id === sourceId && src.priority !== 'primary'
          ? { ...src, enabled: !src.enabled }
          : src
      );
      persistAccountSettings(next, undefined);
      return next;
    });
  };

  const ensureCustomSourceExists = (sourceName: string) => {
    setDatabaseSources((prev) => {
      if (prev.some((s) => s.name.toLowerCase() === sourceName.toLowerCase())) {
        return prev;
      }
      const next: DatabaseSourceConfig[] = [
        ...prev,
        {
          id: `custom-src-${Date.now()}`,
          name: sourceName,
          description: 'Catálogo pessoal conectado dentro da sua conta individual.',
          priority: 'custom',
          enabled: true,
        },
      ];
      persistAccountSettings(next, undefined);
      return next;
    });
  };

  // Adições pelo modal "Fontes" vão EXCLUSIVAMENTE para o Banco de Dados Pessoal da conta
  const handleAddPersonalSpeciesFromModal = (
    species: SpeciesRecord,
    customSourceName?: string
  ) => {
    const originAccountId = activeAccountIdRef.current;
    const originToken = activeAuthTokenRef.current;
    if (!originToken || !originAccountId) return;
    void fetch('/api/account/species', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${originToken}`,
      },
      body: JSON.stringify({
        scientificName: species.scientificName,
        popularName: species.popularName,
        family: species.family,
        genus: species.genus,
        origin: species.origin,
        environment: species.environment,
        seeds: species.seeds,
        notes: customSourceName ? `Origem da entrada: ${customSourceName}` : '',
      }),
    })
      .then((res) =>
        res.ok && activeAccountIdRef.current === originAccountId
          ? refreshAccountWorkspace(originToken, originAccountId)
          : undefined
      )
      .catch(() => {
        // Ignore network failure
      });

    if (customSourceName) {
      ensureCustomSourceExists(customSourceName);
    }
  };

  const handleImportJsonSpeciesToPersonal = (
    speciesList: SpeciesRecord[],
    sourceName: string
  ) => {
    const originAccountId = activeAccountIdRef.current;
    const originToken = activeAuthTokenRef.current;
    if (!originToken || !originAccountId) return;
    void Promise.all(
      speciesList.slice(0, 50).map((sp) =>
        fetch('/api/account/species', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            Authorization: `Bearer ${originToken}`,
          },
          body: JSON.stringify({
            scientificName: sp.scientificName,
            popularName: sp.popularName,
            family: sp.family,
            genus: sp.genus,
            plantType: sp.plantType,
            origin: sp.origin,
            environment: sp.environment,
            reproduction: sp.reproduction,
            height: sp.height,
            leaves: sp.leaves,
            flowers: sp.flowers,
            flowering: sp.flowering,
            fruits: sp.fruits,
            seeds: sp.seeds,
            notes: `Importado de ${sourceName}`,
          }),
        })
      )
    )
      .then(() => {
        if (activeAccountIdRef.current === originAccountId) {
          return refreshAccountWorkspace(originToken, originAccountId);
        }
        return undefined;
      })
      .catch(() => {
        // Ignore partial failures
      });
    ensureCustomSourceExists(sourceName);
  };

  const handleUpdateWhatsApp = (phone: string) => {
    const cleaned = phone.replace(/\D/g, '');
    if (cleaned.length >= 10) {
      setArboretumWhatsApp(cleaned);
      persistAccountSettings(undefined, cleaned);
    }
  };

  return (
    <div className="relative min-h-screen bg-[#133617] text-[#F7F6F2] flex flex-col overflow-x-hidden">
      <SoilWavesBackdrop />
      <OfflineIndicator />

      {authLoading ? (
        <main className="relative z-10 flex-1 flex items-center justify-center p-6">
          <div className="rounded-3xl bg-[#1C201B]/95 border-2 border-[#5E4533] px-8 py-7 flex flex-col items-center text-center shadow-xl">
            <Loader2 className="w-8 h-8 text-[#5BC13B] animate-spin" />
            <p className="mt-3 text-sm font-semibold text-[#E2D8CA]">
              Carregando ambiente SementIA...
            </p>
          </div>
        </main>
      ) : !authAccount || !authToken || isSwitchingAccount ? (
        <main className="relative z-10 flex-1">
          <AccountAuthView
            ownerEmail={ownerEmail}
            ownerConfigured={ownerConfigured}
            ownerManagedByEnv={ownerManagedByEnv}
            currentAccount={isSwitchingAccount ? authAccount : null}
            onCancelSwitch={
              isSwitchingAccount && authAccount
                ? () => setIsSwitchingAccount(false)
                : undefined
            }
            onAuthenticated={handleAuthenticated}
            onRefreshStatus={refreshAuthStatus}
          />
        </main>
      ) : (
        <>
          {/* Compact Top Account Session Bar — Always shows which fixed device account is active */}
          <div className="relative z-20 mx-auto w-full max-w-6xl px-4 sm:px-6 pt-2.5">
            <div className="rounded-2xl bg-[#1A1F1B]/92 border border-[#5E4533] px-3.5 py-2 flex items-center justify-between gap-2.5 shadow-sm">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                    authAccount.role === 'owner'
                      ? 'bg-[#D99B26]/20 border border-[#D99B26] text-[#F6D086]'
                      : 'bg-[#255D24]/50 border border-[#4EA832] text-[#8CE05F]'
                  }`}
                >
                  {authAccount.role === 'owner' ? (
                    <Crown className="w-3.5 h-3.5" />
                  ) : (
                    <ShieldCheck className="w-3.5 h-3.5" />
                  )}
                </span>
                <div className="min-w-0 leading-tight">
                  <p className="text-xs font-bold text-[#F7F6F2] truncate">
                    {authAccount.displayName}
                    <span className="ml-1.5 font-normal text-[#E2D8CA]/75">
                      ({authAccount.username})
                    </span>
                  </p>
                  <p className="text-[10px] text-[#8CE05F] truncate">
                    {authAccount.role === 'owner'
                      ? 'Conta do Dono fixa neste aparelho · Banco Oficial + Minha Galeria'
                      : 'Conta fixa neste aparelho · Minha Galeria isolada'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleOpenAccountSwitcher}
                className="inline-flex items-center justify-center gap-1.5 min-h-[34px] px-3 py-1 rounded-xl bg-[#241B14] border border-[#5E4533] hover:border-[#6BD148] text-[#EFE6D9] text-[11px] font-bold whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                aria-label="Trocar de conta"
              >
                <LogOut className="w-3.5 h-3.5 text-[#8CE05F]" />
                <span>Trocar de conta</span>
              </button>
            </div>
          </div>

          <main className="relative z-10 flex-1">
            {selectedSpecies ? (
              <SpeciesDetailView
                species={selectedSpecies.species}
                capturedImage={selectedSpecies.capturedImage}
                singleImageOnly={selectedSpecies.singleImageOnly}
                arboretumWhatsApp={arboretumWhatsApp}
                onBack={() => setSelectedSpecies(null)}
              />
            ) : selectedTopic ? (
              <InfoDetailView
                topic={selectedTopic}
                onBack={() => setSelectedTopic(null)}
              />
            ) : activeTab === 'home' ? (
              <HomeView
                catalog={fullCatalog}
                databaseSpeciesCount={databaseItems.length || 5}
                onSelectSpecies={handleSelectSpeciesFromHome}
                onSelectTopic={(topic) => setSelectedTopic(topic)}
                onOpenDatabaseTab={() => handleSelectTab('database')}
              />
            ) : activeTab === 'scan' ? (
              <ScanView
                key={authAccount.accountId}
                accountId={authAccount.accountId}
                authToken={authToken}
                catalog={fullCatalog}
                enabledDatabaseNames={enabledDatabaseNames}
                onSpeciesIdentified={handleSpeciesIdentified}
              />
            ) : activeTab === 'database' ? (
              <DatabaseView
                key={authAccount.accountId}
                account={authAccount}
                authToken={authToken}
                onOpenExternalConfig={() => setShowDbModal(true)}
                onDatabaseMutated={() => void refreshOfficialDatabase()}
              />
            ) : (
              <GalleryView
                accountDisplayName={authAccount.displayName}
                entries={gallery}
                onOpenEntry={handleOpenGalleryEntry}
                onRemoveEntry={handleRemoveGalleryEntry}
                onGoToScan={() => handleSelectTab('scan')}
              />
            )}
          </main>

          <BottomNav
            activeTab={activeTab}
            galleryCount={gallery.length}
            onSelectTab={handleSelectTab}
          />

          <DatabaseConfigModal
            isOpen={showDbModal}
            sources={databaseSources}
            customSpeciesCount={personalSpecies.length}
            arboretumWhatsApp={arboretumWhatsApp}
            onClose={() => setShowDbModal(false)}
            onToggleSource={handleToggleDatabaseSource}
            onAddCustomSpecies={handleAddPersonalSpeciesFromModal}
            onImportJsonSpecies={handleImportJsonSpeciesToPersonal}
            onUpdateWhatsApp={handleUpdateWhatsApp}
          />
        </>
      )}
    </div>
  );
}
