import React, { useMemo, useState } from 'react';
import { Calendar, Crown, Mail, RefreshCw, Search, User, Users } from 'lucide-react';
import type { RegisteredAccountMetadata } from '../types/species';

interface UsersViewProps {
  accounts: RegisteredAccountMetadata[];
  currentAccountId: string;
  isSyncing: boolean;
  onRefresh: () => void;
}

function formatCreationDateBR(isoDate?: string): string {
  if (!isoDate) return '—';
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return '—';
  const day = String(parsed.getDate()).padStart(2, '0');
  const month = String(parsed.getMonth() + 1).padStart(2, '0');
  const year = parsed.getFullYear();
  return `${day}/${month}/${year}`;
}

export const UsersView: React.FC<UsersViewProps> = React.memo(
  ({ accounts, currentAccountId, isSyncing, onRefresh }) => {
    const [searchQuery, setSearchQuery] = useState('');

    const filteredAccounts = useMemo(() => {
      const q = searchQuery.trim().toLowerCase();
      if (!q) return accounts;
      return accounts.filter(
        (acc) =>
          acc.displayName.toLowerCase().includes(q) ||
          acc.username.toLowerCase().includes(q)
      );
    }, [accounts, searchQuery]);

    const standardCount = useMemo(
      () => accounts.filter((acc) => acc.role !== 'owner').length,
      [accounts]
    );

    return (
      <div className="mx-auto w-full max-w-4xl px-4 sm:px-6 pt-5 pb-28 space-y-5">
        {/* Header Card */}
        <section className="rounded-[28px] bg-[#1C201B]/95 border-2 border-[#5E4533] p-5 sm:p-6 shadow-[0_12px_32px_rgba(0,0,0,0.4)]">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div className="w-11 h-11 rounded-2xl bg-[#D99B26]/20 border-2 border-[#D99B26] flex items-center justify-center shrink-0">
                <Users className="w-5 h-5 text-[#F6D086]" />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h1 className="font-display text-lg sm:text-xl font-extrabold text-[#F7F6F2] tracking-[0.02em]">
                    Usuários Cadastrados
                  </h1>
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-[#D99B26]/15 border border-[#D99B26]/60 text-[10px] font-bold uppercase tracking-[0.05em] text-[#F6D086]">
                    <Crown className="w-3 h-3" />
                    Acesso exclusivo do Dono
                  </span>
                </div>
                <p className="mt-1 text-xs text-[#E2D8CA]/85 leading-relaxed">
                  Painel leve de controle com nome da conta, identificador de login e data de criação.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onRefresh}
              disabled={isSyncing}
              className="inline-flex items-center justify-center gap-2 min-h-[40px] px-4 py-2 rounded-xl bg-[#241B14] border border-[#5E4533] hover:border-[#6BD148] disabled:opacity-60 text-xs font-bold text-[#EFE6D9] transition-colors cursor-pointer shrink-0"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 text-[#8CE05F] ${isSyncing ? 'animate-spin' : ''}`}
              />
              <span>{isSyncing ? 'Atualizando...' : 'Atualizar lista'}</span>
            </button>
          </div>

          {/* Summary Metrics */}
          <div className="mt-4 grid grid-cols-2 gap-3">
            <div className="rounded-2xl bg-[#121713] border border-[#433326] px-4 py-3">
              <p className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#E2D8CA]/70">
                Total de Contas
              </p>
              <p className="mt-0.5 font-display text-2xl font-extrabold text-[#F7F6F2]">
                {accounts.length}
              </p>
            </div>
            <div className="rounded-2xl bg-[#121713] border border-[#433326] px-4 py-3">
              <p className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#E2D8CA]/70">
                Contas Individuais
              </p>
              <p className="mt-0.5 font-display text-2xl font-extrabold text-[#8CE05F]">
                {standardCount}
              </p>
            </div>
          </div>

          {/* Lightweight Search Filter */}
          {accounts.length > 0 && (
            <div className="mt-4 relative">
              <Search className="w-4 h-4 text-[#E2D8CA]/55 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filtrar por nome da conta, e-mail ou usuário..."
                aria-label="Filtrar usuários cadastrados"
                className="w-full min-h-[42px] pl-10 pr-4 rounded-xl bg-[#121713] border border-[#5E4533] text-xs sm:text-sm text-[#F7F6F2] placeholder:text-[#E2D8CA]/45 focus:border-[#5BC13B] focus:outline-none"
              />
            </div>
          )}
        </section>

        {/* Accounts List (Lightweight metadata only — zero heavy images) */}
        <section aria-label="Lista de contas cadastradas" className="space-y-3">
          {filteredAccounts.length === 0 ? (
            <div className="rounded-3xl bg-[#1C201B]/95 border border-[#5E4533] px-6 py-10 text-center">
              <Users className="w-8 h-8 text-[#8CE05F]/60 mx-auto mb-2.5" />
              <p className="text-sm font-bold text-[#F7F6F2]">
                {accounts.length === 0
                  ? 'Nenhuma conta registrada neste dispositivo ainda.'
                  : 'Nenhuma conta encontrada para esse filtro.'}
              </p>
              <p className="mt-1 text-xs text-[#E2D8CA]/75">
                {accounts.length === 0
                  ? 'As contas criadas aparecerão automaticamente aqui.'
                  : 'Tente buscar por outro nome ou e-mail.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3">
              {filteredAccounts.map((account) => {
                const isOwnerAccount = account.role === 'owner';
                const isCurrent = account.accountId === currentAccountId;
                return (
                  <article
                    key={account.accountId}
                    className={`rounded-2xl bg-[#1C201B]/95 border px-4 py-3.5 sm:px-5 sm:py-4 transition-colors ${
                      isOwnerAccount
                        ? 'border-[#D99B26]/70'
                        : 'border-[#5E4533]'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0">
                        <div
                          className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 mt-0.5 ${
                            isOwnerAccount
                              ? 'bg-[#D99B26]/20 border-[#D99B26] text-[#F6D086]'
                              : 'bg-[#255D24]/45 border-[#4EA832] text-[#8CE05F]'
                          }`}
                        >
                          {isOwnerAccount ? (
                            <Crown className="w-4 h-4" />
                          ) : (
                            <User className="w-4 h-4" />
                          )}
                        </div>

                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h2 className="text-sm font-bold text-[#F7F6F2] truncate">
                              {account.displayName}
                            </h2>
                            <span
                              className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-[0.04em] ${
                                isOwnerAccount
                                  ? 'bg-[#D99B26]/20 text-[#F6D086] border border-[#D99B26]/60'
                                  : 'bg-[#255D24]/40 text-[#8CE05F] border border-[#4EA832]/60'
                              }`}
                            >
                              {isOwnerAccount ? 'Dono' : 'Usuário'}
                            </span>
                            {isCurrent && (
                              <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-[0.04em] bg-[#241B14] text-[#EFE6D9] border border-[#5E4533]">
                                Sessão atual
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5 text-xs text-[#E2D8CA]/90 break-all">
                            <Mail className="w-3.5 h-3.5 text-[#8CE05F] shrink-0" />
                            <span>{account.username}</span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 sm:flex-col sm:items-end sm:gap-0.5 pl-13 sm:pl-0 shrink-0">
                        <span className="text-[10px] uppercase tracking-[0.05em] font-semibold text-[#E2D8CA]/60">
                          Criada em
                        </span>
                        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#F7F6F2] tabular-nums">
                          <Calendar className="w-3.5 h-3.5 text-[#F6D086]" />
                          <span>{formatCreationDateBR(account.createdAt)}</span>
                        </span>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>
    );
  }
);

UsersView.displayName = 'UsersView';
