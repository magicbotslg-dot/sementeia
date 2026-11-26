import { useCallback, useEffect, useMemo, useState } from 'react';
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
import { ARBORETUM_CATALOG } from './data/arboretumCatalog';
import type {
  ActiveTab,
  DatabaseSourceConfig,
  DatabaseSpeciesItem,
  GalleryEntry,
  InfoTopic,
  SpeciesRecord,
} from './types/species';
import {
  loadArboretumWhatsApp,
  loadCustomSpecies,
  loadDatabaseSources,
  loadGallery,
  saveArboretumWhatsApp,
  saveCustomSpecies,
  saveDatabaseSources,
  saveGallery,
} from './utils/storage';

interface ActiveSpeciesSelection {
  species: SpeciesRecord;
  capturedImage?: string;
  singleImageOnly?: boolean;
}

function mapDatabaseItemToSpeciesRecord(item: DatabaseSpeciesItem): SpeciesRecord {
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
    databaseSource: `${item.pdfFile} · Banco de Dados SementIA`,
    foundInArboretum: true,
    expandedToHerbaria: false,
  };
}

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('home');
  const [selectedTopic, setSelectedTopic] = useState<InfoTopic | null>(null);
  const [selectedSpecies, setSelectedSpecies] = useState<ActiveSpeciesSelection | null>(null);
  const [showDbModal, setShowDbModal] = useState(false);

  const [gallery, setGallery] = useState<GalleryEntry[]>(() => loadGallery());
  const [databaseItems, setDatabaseItems] = useState<DatabaseSpeciesItem[]>([]);
  const [customSpecies, setCustomSpecies] = useState<SpeciesRecord[]>(() =>
    loadCustomSpecies()
  );
  const [databaseSources, setDatabaseSources] = useState<DatabaseSourceConfig[]>(() =>
    loadDatabaseSources()
  );
  const [arboretumWhatsApp, setArboretumWhatsApp] = useState<string>(() =>
    loadArboretumWhatsApp()
  );

  const refreshDatabaseSummary = useCallback(async () => {
    try {
      const res = await fetch('/api/database', { headers: { Accept: 'application/json' } });
      if (!res.ok) return;
      const data = (await res.json()) as { species?: DatabaseSpeciesItem[] };
      if (Array.isArray(data.species)) {
        setDatabaseItems(data.species);
      }
    } catch {
      // Keep last known state if offline
    }
  }, []);

  useEffect(() => {
    void refreshDatabaseSummary();
  }, [refreshDatabaseSummary]);

  // Central Banco de Dados records for search on Home & identification context (NEVER auto-added to Minha Galeria)
  const fullCatalog = useMemo(() => {
    const dbMapped = databaseItems.map(mapDatabaseItemToSpeciesRecord);
    const seen = new Set(dbMapped.map((s) => s.scientificName.toLowerCase()));
    const extraCustom = customSpecies.filter(
      (sp) => !seen.has(sp.scientificName.toLowerCase())
    );
    return [...dbMapped, ...extraCustom, ...ARBORETUM_CATALOG];
  }, [databaseItems, customSpecies]);

  const enabledDatabaseNames = useMemo(
    () => databaseSources.filter((s) => s.enabled).map((s) => s.name),
    [databaseSources]
  );

  useEffect(() => {
    try {
      window.scrollTo(0, 0);
    } catch {
      // Ignore scroll errors in restricted mobile WebViews
    }
  }, [activeTab, selectedTopic, selectedSpecies]);

  /**
   * Regra estrita da aba "Minha Galeria":
   * Registra APENAS sementes confirmadas após envio de imagem pelo usuário,
   * com estritamente 1 imagem representativa por semente e sem duplicar a mesma espécie.
   */
  const recordRegisteredSeedToGallery = (
    species: SpeciesRecord,
    capturedImage: string
  ) => {
    if (!capturedImage) return;
    setGallery((prev) => {
      const sciKey = species.scientificName.trim().toLowerCase();
      const withoutDuplicate = prev.filter(
        (item) => item.species.scientificName.trim().toLowerCase() !== sciKey
      );

      const singleImageSpecies: SpeciesRecord = {
        ...species,
        images: [capturedImage],
      };

      const newEntry: GalleryEntry = {
        entryId: `registered-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        species: singleImageSpecies,
        capturedImage,
        sourceType: 'scanned',
        timestamp: new Date().toISOString(),
        materialType: species.materialType,
      };

      const next = [newEntry, ...withoutDuplicate];
      saveGallery(next);
      return next;
    });
  };

  const handleSelectTab = (tab: ActiveTab) => {
    setSelectedTopic(null);
    setSelectedSpecies(null);
    setActiveTab(tab);
  };

  // Visualização informativa a partir do Início — NÃO registra na Minha Galeria
  const handleSelectSpeciesFromHome = (species: SpeciesRecord) => {
    setSelectedSpecies({ species, singleImageOnly: false });
  };

  // Identificação concluída com imagem enviada — registra na Minha Galeria com 1 imagem
  const handleSpeciesIdentified = (
    species: SpeciesRecord,
    capturedImage: string
  ) => {
    recordRegisteredSeedToGallery(species, capturedImage);
    setSelectedSpecies({
      species: { ...species, images: [capturedImage] },
      capturedImage,
      singleImageOnly: true,
    });
  };

  // Abertura de item da Minha Galeria — estritamente 1 imagem representativa
  const handleOpenGalleryEntry = (entry: GalleryEntry) => {
    setSelectedSpecies({
      species: entry.species,
      capturedImage: entry.capturedImage,
      singleImageOnly: true,
    });
  };

  const handleRemoveGalleryEntry = (entryId: string) => {
    setGallery((prev) => {
      const next = prev.filter((item) => item.entryId !== entryId);
      saveGallery(next);
      return next;
    });
  };

  const handleToggleDatabaseSource = (sourceId: string) => {
    setDatabaseSources((prev) => {
      const next = prev.map((src) =>
        src.id === sourceId && src.priority !== 'primary'
          ? { ...src, enabled: !src.enabled }
          : src
      );
      saveDatabaseSources(next);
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
          description: 'Catálogo personalizado conectado pelo usuário para consulta prioritária.',
          priority: 'custom',
          enabled: true,
        },
      ];
      saveDatabaseSources(next);
      return next;
    });
  };

  const handleAddCustomSpecies = (
    species: SpeciesRecord,
    customSourceName?: string
  ) => {
    setCustomSpecies((prev) => {
      const exists = prev.some(
        (s) => s.scientificName.toLowerCase() === species.scientificName.toLowerCase()
      );
      const next = exists ? prev : [species, ...prev];
      saveCustomSpecies(next);
      return next;
    });
    if (customSourceName) {
      ensureCustomSourceExists(customSourceName);
    }
  };

  const handleImportJsonSpecies = (
    speciesList: SpeciesRecord[],
    sourceName: string
  ) => {
    setCustomSpecies((prev) => {
      const existingNames = new Set(prev.map((s) => s.scientificName.toLowerCase()));
      const uniqueIncoming = speciesList.filter(
        (s) => !existingNames.has(s.scientificName.toLowerCase())
      );
      const next = [...uniqueIncoming, ...prev];
      saveCustomSpecies(next);
      return next;
    });
    ensureCustomSourceExists(sourceName);
  };

  const handleUpdateWhatsApp = (phone: string) => {
    const cleaned = phone.replace(/\D/g, '');
    if (cleaned.length >= 10) {
      setArboretumWhatsApp(cleaned);
      saveArboretumWhatsApp(cleaned);
    }
  };

  return (
    <div className="relative min-h-screen bg-[#133617] text-[#F7F6F2] flex flex-col overflow-x-hidden">
      <SoilWavesBackdrop />
      <OfflineIndicator />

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
            catalog={fullCatalog}
            enabledDatabaseNames={enabledDatabaseNames}
            onSpeciesIdentified={handleSpeciesIdentified}
          />
        ) : activeTab === 'database' ? (
          <DatabaseView
            onOpenExternalConfig={() => setShowDbModal(true)}
            onDatabaseMutated={() => void refreshDatabaseSummary()}
          />
        ) : (
          <GalleryView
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
        customSpeciesCount={customSpecies.length}
        arboretumWhatsApp={arboretumWhatsApp}
        onClose={() => setShowDbModal(false)}
        onToggleSource={handleToggleDatabaseSource}
        onAddCustomSpecies={handleAddCustomSpecies}
        onImportJsonSpecies={handleImportJsonSpecies}
        onUpdateWhatsApp={handleUpdateWhatsApp}
      />
    </div>
  );
}
