import React, { useEffect, useState } from 'react';
import { Check, Database, Plus, Upload, X } from 'lucide-react';
import type { DatabaseSourceConfig, SpeciesRecord } from '../types/species';

interface DatabaseConfigModalProps {
  isOpen: boolean;
  sources: DatabaseSourceConfig[];
  customSpeciesCount: number;
  arboretumWhatsApp: string;
  onClose: () => void;
  onToggleSource: (sourceId: string) => void;
  onAddCustomSpecies: (species: SpeciesRecord, customSourceName?: string) => void;
  onImportJsonSpecies: (speciesList: SpeciesRecord[], sourceName: string) => void;
  onUpdateWhatsApp: (phone: string) => void;
}

type ModalTab = 'sources' | 'add-species' | 'import';

export const DatabaseConfigModal: React.FC<DatabaseConfigModalProps> = ({
  isOpen,
  sources,
  customSpeciesCount,
  arboretumWhatsApp,
  onClose,
  onToggleSource,
  onAddCustomSpecies,
  onImportJsonSpecies,
  onUpdateWhatsApp,
}) => {
  const [activeTab, setActiveTab] = useState<ModalTab>('sources');

  const [sourceName, setSourceName] = useState('Programa Arboretum');
  const [scientificName, setScientificName] = useState('');
  const [popularName, setPopularName] = useState('');
  const [family, setFamily] = useState('');
  const [origin, setOrigin] = useState('');
  const [seedsDesc, setSeedsDesc] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  const [importBaseName, setImportBaseName] = useState('Banco Programa Arboretum');
  const [jsonText, setJsonText] = useState('');
  const [importError, setImportError] = useState<string | null>(null);

  const [whatsappInput, setWhatsappInput] = useState(arboretumWhatsApp);
  const [whatsappSaved, setWhatsappSaved] = useState(false);

  useEffect(() => {
    setWhatsappInput(arboretumWhatsApp);
  }, [arboretumWhatsApp]);

  if (!isOpen) return null;

  const handleAddSpeciesSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!scientificName.trim() || !popularName.trim()) return;

    const genus = scientificName.trim().split(/\s+/)[0] || '';
    const newRecord: SpeciesRecord = {
      id: `custom-${Date.now()}`,
      scientificName: scientificName.trim(),
      popularName: popularName.trim(),
      family: family.trim() || 'Não informada',
      genus,
      plantType: 'Não informado',
      origin: origin.trim() || 'Não informada',
      environment: 'Não informado',
      reproduction: 'Não informado',
      height: 'Não informado',
      leaves: 'Não informado',
      flowers: 'Não informado',
      flowering: 'Não informado',
      fruits: 'Não informado',
      seeds: seedsDesc.trim() || 'Não informado',
      images: [],
      databaseSource: sourceName.trim() || 'Base Personalizada',
      foundInArboretum: true,
      expandedToHerbaria: false,
      isCustom: true,
    };

    onAddCustomSpecies(newRecord, sourceName.trim() || 'Base Personalizada');
    setScientificName('');
    setPopularName('');
    setFamily('');
    setOrigin('');
    setSeedsDesc('');
    setFeedback(
      `Espécie "${newRecord.popularName}" adicionada ao seu Banco de Dados Pessoal (exclusivo da sua conta).`
    );
    window.setTimeout(() => setFeedback(null), 3500);
  };

  const handleImportJson = () => {
    setImportError(null);
    try {
      const parsed = JSON.parse(jsonText);
      const list = Array.isArray(parsed) ? parsed : [parsed];
      const normalized: SpeciesRecord[] = list
        .filter(
          (item) =>
            item &&
            (item.scientificName ||
              item.popularName ||
              item.nomeCientifico ||
              item.nomePopular)
        )
        .map((item, idx) => ({
          id: `import-${Date.now()}-${idx}`,
          scientificName: String(
            item.scientificName || item.nomeCientifico || 'Espécie sem nome'
          ),
          popularName: String(
            item.popularName ||
              item.nomePopular ||
              item.scientificName ||
              'Sem nome popular'
          ),
          family: String(item.family || item.familia || 'Não informada'),
          genus: String(
            item.genus ||
              item.genero ||
              String(item.scientificName || item.nomeCientifico || '').split(/\s+/)[0] ||
              ''
          ),
          plantType: String(item.plantType || item.tipoPlanta || 'Não informado'),
          origin: String(item.origin || item.origem || 'Não informada'),
          environment: String(item.environment || item.ambiente || 'Não informado'),
          reproduction: String(item.reproduction || item.reproducao || 'Não informado'),
          height: String(item.height || item.altura || 'Não informado'),
          leaves: String(item.leaves || item.folhas || 'Não informado'),
          flowers: String(item.flowers || item.flores || 'Não informado'),
          flowering: String(item.flowering || item.floracao || 'Não informado'),
          fruits: String(item.fruits || item.frutos || 'Não informado'),
          seeds: String(item.seeds || item.sementes || 'Não informado'),
          images: Array.isArray(item.images) ? item.images : [],
          databaseSource: importBaseName.trim() || 'Base Importada',
          foundInArboretum: true,
          expandedToHerbaria: false,
          isCustom: true,
        }));

      if (normalized.length === 0) {
        setImportError(
          'Nenhum registro válido encontrado. Inclua os campos "scientificName" e "popularName".'
        );
        return;
      }

      onImportJsonSpecies(normalized, importBaseName.trim() || 'Base Importada');
      setJsonText('');
      setFeedback(`${normalized.length} registro(s) conectados à base "${importBaseName}".`);
      setActiveTab('sources');
    } catch {
      setImportError('JSON inválido. Verifique a formatação do arquivo ou texto colado.');
    }
  };

  const handleFileImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setJsonText(reader.result);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleSaveWhatsApp = () => {
    onUpdateWhatsApp(whatsappInput);
    setWhatsappSaved(true);
    window.setTimeout(() => setWhatsappSaved(false), 2000);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="db-config-title"
    >
      <div className="w-full max-w-xl max-h-[90vh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-[#1A1D19] border border-[#433326] shadow-2xl overflow-hidden">
        <div className="sm:hidden pt-3 pb-1 flex justify-center">
          <span className="w-10 h-1.5 rounded-full bg-[#433326]" aria-hidden="true" />
        </div>

        {/* Header */}
        <div className="px-5 pt-3 sm:pt-5 pb-3 border-b border-[#2E251D] flex items-start justify-between gap-3">
          <div>
            <h2
              id="db-config-title"
              className="font-display text-lg font-bold text-[#F4F3EE]"
            >
              Bases de Dados Configuráveis
            </h2>
            <p className="text-xs text-[#D5CBBF]/80 mt-0.5">
              Conecte seu banco de espécies e gerencie a prioridade de busca da IA.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[44px] min-h-[44px] -mr-2 -mt-1 flex items-center justify-center rounded-xl text-[#D5CBBF] hover:bg-[#221B15] cursor-pointer"
            aria-label="Fechar configuração de bases"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Bar */}
        <div className="px-5 pt-3">
          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#111311] border border-[#433326]">
            <button
              type="button"
              onClick={() => setActiveTab('sources')}
              className={`min-h-[38px] rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                activeTab === 'sources'
                  ? 'bg-[#4EA832] text-[#111311]'
                  : 'text-[#D5CBBF] hover:text-[#F4F3EE]'
              }`}
            >
              Bases ativas
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('add-species')}
              className={`min-h-[38px] rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                activeTab === 'add-species'
                  ? 'bg-[#4EA832] text-[#111311]'
                  : 'text-[#D5CBBF] hover:text-[#F4F3EE]'
              }`}
            >
              Cadastrar
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('import')}
              className={`min-h-[38px] rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                activeTab === 'import'
                  ? 'bg-[#4EA832] text-[#111311]'
                  : 'text-[#D5CBBF] hover:text-[#F4F3EE]'
              }`}
            >
              Importar JSON
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto flex-1 space-y-4">
          {feedback && (
            <div className="rounded-xl bg-[#1F3A20] border border-[#55B237]/60 px-3.5 py-2.5 text-xs font-medium text-[#F4F3EE]">
              {feedback}
            </div>
          )}

          {activeTab === 'sources' && (
            <>
              <div className="space-y-3">
                {sources.map((src) => (
                  <div
                    key={src.id}
                    className="rounded-2xl bg-[#111311] border border-[#433326] p-4 flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <Database className="w-4 h-4 text-[#55B237] shrink-0" />
                        <p className="font-display font-bold text-sm text-[#F4F3EE]">
                          {src.name}
                        </p>
                      </div>
                      <p className="mt-1 text-xs text-[#D5CBBF]/80 leading-relaxed">
                        {src.description}
                      </p>
                      <p className="mt-1.5 text-[11px] font-semibold text-[#55B237]">
                        {src.priority === 'primary'
                          ? '1ª prioridade · Consulta inicial da IA'
                          : src.priority === 'fallback'
                            ? '2ª prioridade · Ampliação automática'
                            : 'Base conectada pelo usuário'}
                      </p>
                    </div>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={src.enabled}
                      disabled={src.priority === 'primary'}
                      onClick={() => onToggleSource(src.id)}
                      className={`mt-1 w-11 h-6 rounded-full transition-colors shrink-0 relative cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                        src.enabled ? 'bg-[#4EA832]' : 'bg-[#2E251D]'
                      }`}
                      aria-label={`Alternar base ${src.name}`}
                    >
                      <span
                        className={`block w-5 h-5 rounded-full bg-[#F4F3EE] shadow-xs transition-transform ${
                          src.enabled ? 'translate-x-5.5' : 'translate-x-0.5'
                        }`}
                      />
                    </button>
                  </div>
                ))}
              </div>

              <p className="text-xs text-[#D5CBBF]/80">
                Espécies no seu Banco de Dados Pessoal (privado desta conta):{' '}
                <strong className="text-[#F4F3EE] tabular-nums">{customSpeciesCount}</strong>
              </p>

              <div className="pt-4 border-t border-[#2E251D]">
                <label
                  htmlFor="whatsapp-arboretum-input"
                  className="block text-xs font-bold text-[#F4F3EE]"
                >
                  WhatsApp do Programa Arboretum
                </label>
                <p className="text-[11px] text-[#D5CBBF]/75 mt-0.5">
                  Informe com DDI e DDD (apenas números).
                </p>
                <div className="mt-2 flex gap-2">
                  <input
                    id="whatsapp-arboretum-input"
                    type="tel"
                    value={whatsappInput}
                    onChange={(e) => setWhatsappInput(e.target.value)}
                    className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-[#111311] border border-[#433326] text-sm font-mono text-[#F4F3EE] focus:border-[#55B237] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleSaveWhatsApp}
                    className="min-h-[44px] px-4 rounded-xl bg-[#4EA832] hover:bg-[#3F8E27] text-[#111311] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    {whatsappSaved ? (
                      <>
                        <Check className="w-4 h-4" />
                        <span>Salvo</span>
                      </>
                    ) : (
                      <span>Salvar</span>
                    )}
                  </button>
                </div>
              </div>
            </>
          )}

          {activeTab === 'add-species' && (
            <form onSubmit={handleAddSpeciesSubmit} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-[#EAE1D5] mb-1">
                  Nome da base de dados
                </label>
                <input
                  type="text"
                  value={sourceName}
                  onChange={(e) => setSourceName(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#111311] border border-[#433326] text-sm text-[#F4F3EE] focus:border-[#55B237] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#EAE1D5] mb-1">
                    Nome popular *
                  </label>
                  <input
                    type="text"
                    required
                    value={popularName}
                    onChange={(e) => setPopularName(e.target.value)}
                    placeholder="Digite o nome popular"
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#111311] border border-[#433326] text-sm text-[#F4F3EE] placeholder:text-[#D5CBBF]/45 focus:border-[#55B237] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#EAE1D5] mb-1">
                    Nome científico *
                  </label>
                  <input
                    type="text"
                    required
                    value={scientificName}
                    onChange={(e) => setScientificName(e.target.value)}
                    placeholder="Digite o nome científico"
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#111311] border border-[#433326] text-sm italic text-[#F4F3EE] placeholder:text-[#D5CBBF]/45 focus:border-[#55B237] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#EAE1D5] mb-1">
                    Família botânica
                  </label>
                  <input
                    type="text"
                    value={family}
                    onChange={(e) => setFamily(e.target.value)}
                    placeholder="Digite a família"
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#111311] border border-[#433326] text-sm text-[#F4F3EE] placeholder:text-[#D5CBBF]/45 focus:border-[#55B237] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#EAE1D5] mb-1">
                    Origem
                  </label>
                  <input
                    type="text"
                    value={origin}
                    onChange={(e) => setOrigin(e.target.value)}
                    placeholder="Digite a origem"
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#111311] border border-[#433326] text-sm text-[#F4F3EE] placeholder:text-[#D5CBBF]/45 focus:border-[#55B237] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#EAE1D5] mb-1">
                  Observações / características
                </label>
                <textarea
                  rows={2}
                  value={seedsDesc}
                  onChange={(e) => setSeedsDesc(e.target.value)}
                  placeholder="Informe características adicionais..."
                  className="w-full p-3 rounded-xl bg-[#111311] border border-[#433326] text-sm text-[#F4F3EE] placeholder:text-[#D5CBBF]/45 focus:border-[#55B237] focus:outline-none"
                />
              </div>

              <button
                type="submit"
                className="w-full min-h-[46px] rounded-xl bg-[#4EA832] hover:bg-[#3F8E27] text-[#111311] font-display font-extrabold text-xs uppercase tracking-[0.06em] flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Adicionar à base de busca</span>
              </button>
            </form>
          )}

          {activeTab === 'import' && (
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-[#EAE1D5] mb-1">
                  Nome do banco de dados conectado
                </label>
                <input
                  type="text"
                  value={importBaseName}
                  onChange={(e) => setImportBaseName(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#111311] border border-[#433326] text-sm text-[#F4F3EE] focus:border-[#55B237] focus:outline-none"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-semibold text-[#EAE1D5]">
                    Dados em JSON
                  </label>
                  <label className="text-xs font-semibold text-[#55B237] hover:underline cursor-pointer inline-flex items-center gap-1">
                    <Upload className="w-3.5 h-3.5" />
                    <span>Carregar arquivo .json</span>
                    <input
                      type="file"
                      accept=".json,application/json"
                      onChange={handleFileImport}
                      className="hidden"
                    />
                  </label>
                </div>
                <textarea
                  rows={5}
                  value={jsonText}
                  onChange={(e) => setJsonText(e.target.value)}
                  placeholder="Cole aqui o JSON do seu banco de dados..."
                  className="w-full p-3 rounded-xl bg-[#111311] border border-[#433326] text-xs font-mono text-[#F4F3EE] placeholder:text-[#D5CBBF]/45 focus:border-[#55B237] focus:outline-none"
                />
              </div>

              {importError && (
                <p className="text-xs text-[#F8B4AD]">{importError}</p>
              )}

              <button
                type="button"
                onClick={handleImportJson}
                disabled={!jsonText.trim()}
                className="w-full min-h-[46px] rounded-xl bg-[#4EA832] hover:bg-[#3F8E27] disabled:opacity-40 text-[#111311] font-display font-extrabold text-xs uppercase tracking-[0.06em] transition-colors cursor-pointer"
              >
                Conectar banco de dados
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
