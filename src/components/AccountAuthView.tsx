import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Crown,
  KeyRound,
  Loader2,
  Lock,
  LogIn,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import type { AuthAccountInfo } from '../types/species';
import { BrandLogo } from './BrandLogo';

interface AccountAuthViewProps {
  ownerEmail: string;
  ownerConfigured: boolean;
  ownerManagedByEnv: boolean;
  currentAccount?: AuthAccountInfo | null;
  onCancelSwitch?: () => void;
  onAuthenticated: (account: AuthAccountInfo, token: string) => void;
  onRefreshStatus: () => Promise<void>;
}

type AuthTab = 'login' | 'register' | 'owner';

export const AccountAuthView: React.FC<AccountAuthViewProps> = ({
  ownerEmail,
  ownerConfigured,
  ownerManagedByEnv,
  currentAccount,
  onCancelSwitch,
  onAuthenticated,
  onRefreshStatus,
}) => {
  const [activeTab, setActiveTab] = useState<AuthTab>('login');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Standard login
  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Register new individual account
  const [regDisplayName, setRegDisplayName] = useState('');
  const [regUsername, setRegUsername] = useState('');
  const [regPassword, setRegPassword] = useState('');

  // Owner login / first-run claim
  const [ownerDisplayName, setOwnerDisplayName] = useState('Dono do SementIA');
  const [ownerPassword, setOwnerPassword] = useState('');
  const [ownerPasswordConfirm, setOwnerPasswordConfirm] = useState('');

  const switchTab = (tab: AuthTab) => {
    setActiveTab(tab);
    setErrorMsg(null);
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setBusy(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          username: loginUsername.trim(),
          password: loginPassword,
        }),
      });
      const data = (await res.json()) as {
        account?: AuthAccountInfo;
        token?: string;
        error?: string;
      };
      if (!res.ok || !data.account || !data.token) {
        throw new Error(data.error || 'Usuário ou senha incorretos.');
      }
      onAuthenticated(data.account, data.token);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Não foi possível entrar.');
    } finally {
      setBusy(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setBusy(true);
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          displayName: regDisplayName.trim(),
          username: regUsername.trim(),
          password: regPassword,
        }),
      });
      const data = (await res.json()) as {
        account?: AuthAccountInfo;
        token?: string;
        error?: string;
      };
      if (!res.ok || !data.account || !data.token) {
        throw new Error(data.error || 'Não foi possível criar sua conta.');
      }
      onAuthenticated(data.account, data.token);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Não foi possível criar a conta.');
    } finally {
      setBusy(false);
    }
  };

  const handleOwnerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!ownerConfigured) {
      if (ownerPassword.trim().length < 6) {
        setErrorMsg('A senha do dono deve ter pelo menos 6 caracteres.');
        return;
      }
      if (ownerPassword !== ownerPasswordConfirm) {
        setErrorMsg('As senhas digitadas não conferem.');
        return;
      }
    }

    setBusy(true);
    try {
      const endpoint = ownerConfigured ? '/api/auth/login' : '/api/auth/claim-owner';
      const body = ownerConfigured
        ? { username: ownerEmail, password: ownerPassword }
        : { password: ownerPassword, displayName: ownerDisplayName.trim() || 'Dono do SementIA' };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(body),
      });
      const data = (await res.json()) as {
        account?: AuthAccountInfo;
        token?: string;
        error?: string;
      };
      if (!res.ok || !data.account || !data.token) {
        if (res.status === 409) {
          await onRefreshStatus();
        }
        throw new Error(data.error || 'Não foi possível autenticar a conta do dono.');
      }
      await onRefreshStatus();
      onAuthenticated(data.account, data.token);
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Erro ao autenticar conta do dono.'
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center px-4 py-8">
      <div className="w-full max-w-md space-y-5">
        {/* Active Fixed Account Return Bar during manual account switch */}
        {currentAccount && onCancelSwitch && (
          <div className="rounded-2xl bg-[#1A1F1B]/95 border border-[#4EA832]/70 px-4 py-3 flex items-center justify-between gap-3 shadow-md">
            <div className="min-w-0">
              <p className="text-[11px] font-bold text-[#8CE05F] uppercase tracking-[0.04em]">
                Trocar de conta
              </p>
              <p className="text-xs text-[#E2D8CA] truncate">
                Conta fixa atual: <strong className="text-[#F7F6F2]">{currentAccount.displayName}</strong> ({currentAccount.username})
              </p>
            </div>
            <button
              type="button"
              onClick={onCancelSwitch}
              className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl bg-[#241B14] border border-[#5E4533] hover:border-[#6BD148] text-[#EFE6D9] text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5 text-[#8CE05F]" />
              <span>Voltar</span>
            </button>
          </div>
        )}

        {/* Brand Header */}
        <div className="rounded-[28px] bg-[#1C201B]/95 border-2 border-[#5E4533] px-6 py-6 shadow-[0_14px_38px_rgba(0,0,0,0.45)]">
          <div className="flex flex-col items-center">
            <BrandLogo centered />
            <p className="mt-3 text-center text-xs text-[#E2D8CA]/90 leading-relaxed max-w-xs">
              {currentAccount
                ? 'Sua conta atual permanece ativa neste aparelho até você concluir o login com outra conta.'
                : 'Acesse sua conta individual para mantê-la fixa neste aparelho com sua Minha Galeria isolada e protegida.'}
            </p>
          </div>

          {/* Auth Mode Tabs */}
          <div className="mt-5 grid grid-cols-3 gap-1 p-1 rounded-2xl bg-[#121713] border border-[#433326]">
            <button
              type="button"
              onClick={() => switchTab('login')}
              className={`min-h-[40px] rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                activeTab === 'login'
                  ? 'bg-[#4EA832] text-[#111311]'
                  : 'text-[#E2D8CA] hover:text-[#F7F6F2]'
              }`}
            >
              <LogIn className="w-3.5 h-3.5 shrink-0" />
              <span>Entrar</span>
            </button>
            <button
              type="button"
              onClick={() => switchTab('register')}
              className={`min-h-[40px] rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                activeTab === 'register'
                  ? 'bg-[#4EA832] text-[#111311]'
                  : 'text-[#E2D8CA] hover:text-[#F7F6F2]'
              }`}
            >
              <UserPlus className="w-3.5 h-3.5 shrink-0" />
              <span>Criar conta</span>
            </button>
            <button
              type="button"
              onClick={() => switchTab('owner')}
              className={`min-h-[40px] rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                activeTab === 'owner'
                  ? 'bg-[#D99B26] text-[#111311]'
                  : 'text-[#F6D086] hover:text-[#FDE68A]'
              }`}
            >
              <Crown className="w-3.5 h-3.5 shrink-0" />
              <span>Dono</span>
            </button>
          </div>

          {/* Static Credentials Reminder Notice */}
          <div
            role="note"
            className="mt-4 rounded-xl bg-[#2B2012] border border-[#D99B26]/80 px-3.5 py-3 flex items-start gap-2.5 text-[11.5px] text-[#F6E3BC] leading-relaxed"
          >
            <AlertTriangle className="w-4 h-4 text-[#F6D086] shrink-0 mt-0.5" />
            <p>
              Atenção: Anote ou memorize bem o seu e-mail ou nome de usuário e a sua senha. Como não há recuperação automática, você precisará deles para entrar novamente e evitar perder o acesso à sua conta.
            </p>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="mt-4 rounded-xl bg-[#2A1614] border border-[#993B2C] px-3.5 py-2.5 text-xs text-[#F8B4AD] leading-relaxed"
            >
              {errorMsg}
            </div>
          )}

          {/* TAB 1: LOGIN */}
          {activeTab === 'login' && (
            <form onSubmit={(e) => void handleLogin(e)} className="mt-4 space-y-3">
              <div>
                <label
                  htmlFor="login-username"
                  className="block text-xs font-semibold text-[#EFE6D9] mb-1"
                >
                  Usuário ou e-mail
                </label>
                <input
                  id="login-username"
                  type="text"
                  required
                  autoComplete="username"
                  value={loginUsername}
                  onChange={(e) => setLoginUsername(e.target.value)}
                  placeholder="Ex.: pedro, nata ou e-mail"
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#121713] border border-[#5E4533] text-sm text-[#F7F6F2] placeholder:text-[#E2D8CA]/45 focus:border-[#5BC13B] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="login-password"
                  className="block text-xs font-semibold text-[#EFE6D9] mb-1"
                >
                  Senha
                </label>
                <input
                  id="login-password"
                  type="password"
                  required
                  autoComplete="current-password"
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="Digite sua senha"
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#121713] border border-[#5E4533] text-sm text-[#F7F6F2] placeholder:text-[#E2D8CA]/45 focus:border-[#5BC13B] focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full min-h-[46px] rounded-xl bg-[#4EA832] hover:bg-[#3F8E27] disabled:opacity-50 text-[#111311] font-display font-extrabold text-xs uppercase tracking-[0.06em] flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                {busy ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Entrando...</span>
                  </>
                ) : (
                  <>
                    <LogIn className="w-4 h-4" />
                    <span>Entrar na minha conta</span>
                  </>
                )}
              </button>

              <p className="text-[11px] text-center text-[#E2D8CA]/75 pt-1">
                Ainda não tem conta?{' '}
                <button
                  type="button"
                  onClick={() => switchTab('register')}
                  className="font-bold text-[#6BD148] hover:underline cursor-pointer"
                >
                  Criar conta individual
                </button>
              </p>
            </form>
          )}

          {/* TAB 2: REGISTER STANDARD ACCOUNT */}
          {activeTab === 'register' && (
            <form onSubmit={(e) => void handleRegister(e)} className="mt-4 space-y-3">
              <div>
                <label
                  htmlFor="reg-display-name"
                  className="block text-xs font-semibold text-[#EFE6D9] mb-1"
                >
                  Seu nome
                </label>
                <input
                  id="reg-display-name"
                  type="text"
                  required
                  value={regDisplayName}
                  onChange={(e) => setRegDisplayName(e.target.value)}
                  placeholder="Ex.: Pedro ou Nata"
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#121713] border border-[#5E4533] text-sm text-[#F7F6F2] placeholder:text-[#E2D8CA]/45 focus:border-[#5BC13B] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="reg-username"
                  className="block text-xs font-semibold text-[#EFE6D9] mb-1"
                >
                  E-mail ou nome de usuário (para login)
                </label>
                <input
                  id="reg-username"
                  type="text"
                  required
                  autoComplete="username"
                  value={regUsername}
                  onChange={(e) => setRegUsername(e.target.value)}
                  placeholder="Ex.: pedro ou pedro@email.com"
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#121713] border border-[#5E4533] text-sm text-[#F7F6F2] placeholder:text-[#E2D8CA]/45 focus:border-[#5BC13B] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="reg-password"
                  className="block text-xs font-semibold text-[#EFE6D9] mb-1"
                >
                  Senha (mínimo 6 caracteres)
                </label>
                <input
                  id="reg-password"
                  type="password"
                  required
                  minLength={6}
                  autoComplete="new-password"
                  value={regPassword}
                  onChange={(e) => setRegPassword(e.target.value)}
                  placeholder="Crie uma senha"
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#121713] border border-[#5E4533] text-sm text-[#F7F6F2] placeholder:text-[#E2D8CA]/45 focus:border-[#5BC13B] focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full min-h-[46px] rounded-xl bg-[#4EA832] hover:bg-[#3F8E27] disabled:opacity-50 text-[#111311] font-display font-extrabold text-xs uppercase tracking-[0.06em] flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                {busy ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Criando conta...</span>
                  </>
                ) : (
                  <>
                    <UserPlus className="w-4 h-4" />
                    <span>Criar minha conta isolada</span>
                  </>
                )}
              </button>
            </form>
          )}

          {/* TAB 3: OWNER ACCESS / FIRST-RUN CLAIM */}
          {activeTab === 'owner' && (
            <form onSubmit={(e) => void handleOwnerSubmit(e)} className="mt-4 space-y-3">
              <div className="rounded-xl bg-[#241B14] border border-[#8A6633] p-3 text-xs text-[#F6E3BC] leading-relaxed space-y-1">
                <p className="font-bold flex items-center gap-1.5 text-[#F6D086]">
                  <Crown className="w-3.5 h-3.5 shrink-0" />
                  <span>Conta do Dono ({ownerEmail})</span>
                </p>
                <p className="text-[11px] text-[#E2D8CA]">
                  {ownerConfigured
                    ? ownerManagedByEnv
                      ? 'Protegida via SEMENTIA_OWNER_PASSWORD no servidor. Somente o dono pode adicionar, editar ou remover itens do Banco de Dados Oficial.'
                      : 'Somente a conta do dono pode adicionar, editar ou remover espécies e imagens do Banco de Dados Oficial.'
                    : 'Primeiro acesso: defina abaixo a senha exclusiva do dono para proteger o Banco de Dados Oficial (ou configure SEMENTIA_OWNER_PASSWORD nos Secrets).'}
                </p>
              </div>

              {!ownerConfigured && (
                <div>
                  <label
                    htmlFor="owner-display-name"
                    className="block text-xs font-semibold text-[#EFE6D9] mb-1"
                  >
                    Nome de exibição do Dono
                  </label>
                  <input
                    id="owner-display-name"
                    type="text"
                    value={ownerDisplayName}
                    onChange={(e) => setOwnerDisplayName(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#121713] border border-[#5E4533] text-sm text-[#F7F6F2] focus:border-[#D99B26] focus:outline-none"
                  />
                </div>
              )}

              <div>
                <label
                  htmlFor="owner-password"
                  className="block text-xs font-semibold text-[#EFE6D9] mb-1"
                >
                  {ownerConfigured
                    ? 'Senha do Dono'
                    : 'Criar senha do Dono (mín. 6 caracteres)'}
                </label>
                <input
                  id="owner-password"
                  type="password"
                  required
                  minLength={6}
                  autoComplete={ownerConfigured ? 'current-password' : 'new-password'}
                  value={ownerPassword}
                  onChange={(e) => setOwnerPassword(e.target.value)}
                  placeholder="Digite a senha exclusiva do dono"
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#121713] border border-[#5E4533] text-sm text-[#F7F6F2] placeholder:text-[#E2D8CA]/45 focus:border-[#D99B26] focus:outline-none"
                />
              </div>

              {!ownerConfigured && (
                <div>
                  <label
                    htmlFor="owner-password-confirm"
                    className="block text-xs font-semibold text-[#EFE6D9] mb-1"
                  >
                    Confirmar senha do Dono
                  </label>
                  <input
                    id="owner-password-confirm"
                    type="password"
                    required
                    minLength={6}
                    autoComplete="new-password"
                    value={ownerPasswordConfirm}
                    onChange={(e) => setOwnerPasswordConfirm(e.target.value)}
                    placeholder="Repita a senha do dono"
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#121713] border border-[#5E4533] text-sm text-[#F7F6F2] placeholder:text-[#E2D8CA]/45 focus:border-[#D99B26] focus:outline-none"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={busy}
                className="w-full min-h-[46px] rounded-xl bg-[#D99B26] hover:bg-[#C4891C] disabled:opacity-50 text-[#111311] font-display font-extrabold text-xs uppercase tracking-[0.06em] flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                {busy ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Validando...</span>
                  </>
                ) : (
                  <>
                    <KeyRound className="w-4 h-4" />
                    <span>
                      {ownerConfigured
                        ? 'Entrar como Dono'
                        : 'Definir senha e ativar Conta do Dono'}
                    </span>
                  </>
                )}
              </button>
            </form>
          )}
        </div>

        {/* Concise Isolation & Protection Summary */}
        <div className="rounded-2xl bg-[#1A1F1B]/90 border border-[#433326] px-4 py-3.5 space-y-2 text-[11px] text-[#E2D8CA]/90">
          <div className="flex items-start gap-2">
            <ShieldCheck className="w-4 h-4 text-[#6BD148] shrink-0 mt-0.5" />
            <p>
              <strong className="text-[#F7F6F2]">Conta fixa e galeria isolada:</strong> sua conta permanece conectada neste aparelho e sua Minha Galeria fica visível apenas para você.
            </p>
          </div>
          <div className="flex items-start gap-2">
            <Lock className="w-4 h-4 text-[#F6D086] shrink-0 mt-0.5" />
            <p>
              <strong className="text-[#F7F6F2]">Banco Oficial protegido:</strong> todos podem consultar as espécies oficiais; somente o dono pode editar ou remover itens oficiais.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
