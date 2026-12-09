import React, { useState, useEffect } from 'react';
import { X, Swords, Zap, AlertTriangle, ShieldCheck, Loader2, LayoutGrid, Crown } from 'lucide-react';
import { Opponent, GameType } from '../types';

interface ChallengeModalProps {
  isOpen: boolean;
  opponent: Opponent | null;
  initialGameType: GameType;
  userTokens: number;
  isInviteMode?: boolean;
  isSubmitting?: boolean;
  errorMessage?: string;
  onCancel: () => void;
  onConfirm: (opponent: Opponent, gameType: GameType, stake: number, variant?: 8 | 10, theme?: 'wood' | 'minimal') => void;
}

const VALID_STAKES = [200, 500, 1000, 2000] as const;

export const ChallengeModal: React.FC<ChallengeModalProps> = ({
  isOpen,
  opponent,
  initialGameType,
  userTokens,
  isInviteMode = false,
  isSubmitting = false,
  errorMessage = '',
  onCancel,
  onConfirm,
}) => {
  const [selectedGame, setSelectedGame] = useState<GameType>(initialGameType);
  const [stake, setStake] = useState<number>(1000);
  const [selectedVariant, setSelectedVariant] = useState<8 | 10>(8);
  const [selectedTheme, setSelectedTheme] = useState<'wood' | 'minimal'>('wood');

  useEffect(() => {
    if (isOpen) {
      setSelectedGame(initialGameType);
      const defaultCandidate = opponent?.defaultStake;
      if (defaultCandidate && (VALID_STAKES as readonly number[]).includes(defaultCandidate)) {
        setStake(defaultCandidate);
      } else {
        setStake(1000);
      }
      setSelectedVariant(8);
      setSelectedTheme('wood');
    }
  }, [isOpen, initialGameType, opponent]);

  if (!isOpen || !opponent) return null;

  const totalPot = stake * 2;
  const platformFee = Math.round(totalPot * 0.15);
  const netWinning = totalPot - platformFee;
  const hasEnoughTokens = userTokens >= stake;

  const stakeOptions = VALID_STAKES;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-4 animate-in fade-in duration-150">
      <div className="w-full max-w-sm bg-[#0d1322] border border-cyan-500/30 rounded-2xl p-5 shadow-2xl relative max-h-[95vh] overflow-y-auto">
        <button
          type="button"
          onClick={onCancel}
          disabled={isSubmitting}
          className="absolute top-4 right-4 p-1.5 rounded-lg text-slate-400 hover:text-white bg-slate-800/60 hover:bg-slate-700 transition disabled:opacity-40"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Title */}
        <div className="text-center mb-4">
          <div className="inline-block px-2.5 py-0.5 bg-cyan-950/70 border border-cyan-800/60 rounded-md text-[10px] uppercase font-bold text-cyan-400 tracking-wider mb-1.5">
            Confirmation du défi
          </div>
          <h3 className="font-display font-bold text-xl text-white">
            DÉFIER L'ADVERSAIRE
          </h3>
        </div>

        {/* Opponent Card */}
        <div className="bg-[#131b2e] border border-slate-700/60 rounded-xl p-3.5 mb-4 flex items-center gap-3">
          <div className="relative">
            {opponent.avatar ? (
              <img
                src={opponent.avatar}
                alt={opponent.name}
                className="w-13 h-13 rounded-full object-cover ring-2 ring-cyan-400/60"
              />
            ) : (
              <div className="w-13 h-13 rounded-full bg-gradient-to-tr from-cyan-600 to-blue-700 flex items-center justify-center font-display font-bold text-lg text-white ring-2 ring-cyan-400/60">
                {opponent.name.charAt(0).toUpperCase()}
              </div>
            )}
            <span className="absolute -bottom-1 -right-1 px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-cyan-500 text-black font-display">
              Niv.{opponent.level}
            </span>
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between">
              <h4 className="font-display font-bold text-base text-white truncate">
                {opponent.name}
              </h4>
              <span className="text-[11px] font-semibold text-emerald-400">
                {opponent.winRate}% victoires
              </span>
            </div>
            <p className="text-xs text-slate-400 truncate mt-0.5">
              {opponent.region} · {opponent.chessElo} ELO
            </p>
          </div>
        </div>

        {/* Game Selector */}
        <div className="mb-4">
          <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-2">
            Discipline E-Sport
          </label>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => setSelectedGame('chess')}
              className={`flex items-center gap-2 p-2.5 rounded-xl border text-left transition-all ${
                selectedGame === 'chess'
                  ? 'bg-cyan-950/60 border-cyan-400 text-white shadow-[0_0_12px_rgba(0,229,255,0.2)]'
                  : 'bg-[#131b2e]/60 border-slate-700/60 text-slate-400 hover:text-slate-200'
              }`}
            >
              <div className={`p-1.5 rounded-lg ${selectedGame === 'chess' ? 'bg-cyan-500/20 text-cyan-400' : 'bg-slate-800 text-slate-400'}`}>
                <Swords className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xs font-bold font-display">ÉCHECS</div>
                <div className="text-[10px] text-slate-400">Match officiel</div>
              </div>
            </button>

            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => setSelectedGame('taprace')}
              className={`flex items-center gap-2 p-2.5 rounded-xl border text-left transition-all ${
                selectedGame === 'taprace'
                  ? 'bg-cyan-950/60 border-cyan-400 text-white shadow-[0_0_12px_rgba(0,229,255,0.2)]'
                  : 'bg-[#131b2e]/60 border-slate-700/60 text-slate-400 hover:text-slate-200'
              }`}
            >
              <div className={`p-1.5 rounded-lg ${selectedGame === 'taprace' ? 'bg-cyan-500/20 text-cyan-400' : 'bg-slate-800 text-slate-400'}`}>
                <Zap className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xs font-bold font-display">TAP RACE</div>
                <div className="text-[10px] text-slate-400">15 secondes</div>
              </div>
            </button>

            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => setSelectedGame('connect4')}
              className={`flex items-center gap-2 p-2.5 rounded-xl border text-left transition-all ${
                selectedGame === 'connect4'
                  ? 'bg-emerald-950/60 border-emerald-400 text-white shadow-[0_0_12px_rgba(16,185,129,0.2)]'
                  : 'bg-[#131b2e]/60 border-slate-700/60 text-slate-400 hover:text-slate-200'
              }`}
            >
              <div className={`p-1.5 rounded-lg ${selectedGame === 'connect4' ? 'bg-emerald-500/20 text-emerald-400' : 'bg-slate-800 text-slate-400'}`}>
                <LayoutGrid className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xs font-bold font-display">PUISSANCE 4</div>
                <div className="text-[10px] text-slate-400">Grille 7×6</div>
              </div>
            </button>

            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => setSelectedGame('checkers')}
              className={`flex items-center gap-2 p-2.5 rounded-xl border text-left transition-all ${
                selectedGame === 'checkers'
                  ? 'bg-amber-950/60 border-amber-400 text-white shadow-[0_0_12px_rgba(245,158,11,0.2)]'
                  : 'bg-[#131b2e]/60 border-slate-700/60 text-slate-400 hover:text-slate-200'
              }`}
            >
              <div className={`p-1.5 rounded-lg ${selectedGame === 'checkers' ? 'bg-amber-500/20 text-amber-400' : 'bg-slate-800 text-slate-400'}`}>
                <Crown className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xs font-bold font-display">DAMES</div>
                <div className="text-[10px] text-slate-400">Règles officielles</div>
              </div>
            </button>
          </div>
        </div>

        {/* Checkers Variant & Theme Options */}
        {selectedGame === 'checkers' && (
          <div className="mb-4 bg-[#131b2e] border border-amber-500/30 rounded-xl p-3 space-y-2.5">
            <div>
              <label className="block text-[11px] font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
                Variante du plateau
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedVariant(8)}
                  className={`py-1.5 px-2 rounded-lg text-xs font-bold border transition ${
                    selectedVariant === 8
                      ? 'bg-amber-600/40 border-amber-400 text-white'
                      : 'bg-slate-900 border-slate-700 text-slate-400'
                  }`}
                >
                  8×8 Classique
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedVariant(10)}
                  className={`py-1.5 px-2 rounded-lg text-xs font-bold border transition ${
                    selectedVariant === 10
                      ? 'bg-amber-600/40 border-amber-400 text-white'
                      : 'bg-slate-900 border-slate-700 text-slate-400'
                  }`}
                >
                  10×10 International
                </button>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
                Thème visuel (🎨)
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedTheme('wood')}
                  className={`py-1.5 px-2 rounded-lg text-xs font-bold border transition ${
                    selectedTheme === 'wood'
                      ? 'bg-amber-600/40 border-amber-400 text-white'
                      : 'bg-slate-900 border-slate-700 text-slate-400'
                  }`}
                >
                  Bois
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedTheme('minimal')}
                  className={`py-1.5 px-2 rounded-lg text-xs font-bold border transition ${
                    selectedTheme === 'minimal'
                      ? 'bg-amber-600/40 border-amber-400 text-white'
                      : 'bg-slate-900 border-slate-700 text-slate-400'
                  }`}
                >
                  Minimal
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Stake Selector */}
        <div className="mb-4">
          <div className="flex items-center justify-between mb-2">
            <label className="text-xs font-semibold text-slate-300 uppercase tracking-wider">
              Montant de la mise
            </label>
            <span className="text-xs text-slate-400">
              Solde : <strong className="text-white">{userTokens.toLocaleString('fr-FR')}</strong> jetons
            </span>
          </div>

          <div className="grid grid-cols-4 gap-1.5 mb-2">
            {stakeOptions.map((amount) => (
              <button
                key={amount}
                type="button"
                disabled={isSubmitting}
                onClick={() => setStake(amount)}
                className={`py-2 text-xs font-bold font-display rounded-lg border transition ${
                  stake === amount
                    ? 'bg-gradient-to-r from-blue-600 to-cyan-600 border-cyan-300 text-white shadow-md'
                    : 'bg-[#131b2e] border-slate-700/60 text-slate-300 hover:bg-slate-800'
                }`}
              >
                {amount}
              </button>
            ))}
          </div>

          {/* Financial Breakdown Table */}
          <div className="bg-[#131b2e]/80 border border-slate-700/60 rounded-xl p-3 text-xs space-y-1.5">
            <div className="flex justify-between text-slate-300">
              <span>Mise par joueur :</span>
              <span className="font-semibold text-white">{stake.toLocaleString('fr-FR')} jetons</span>
            </div>
            <div className="flex justify-between text-slate-300">
              <span>Cagnotte totale du duel :</span>
              <span className="font-semibold text-white">{totalPot.toLocaleString('fr-FR')} jetons</span>
            </div>
            <div className="flex justify-between text-slate-400">
              <span>Commission plateforme (15%) :</span>
              <span className="text-amber-400/90 font-medium">-{platformFee.toLocaleString('fr-FR')} jetons</span>
            </div>
            <div className="pt-1.5 border-t border-slate-700/60 flex justify-between items-center text-sm">
              <span className="font-bold text-white">Gain net vainqueur :</span>
              <span className="font-display font-bold text-cyan-400 text-base">
                +{netWinning.toLocaleString('fr-FR')} jetons
              </span>
            </div>
          </div>
        </div>

        {/* Security Rule Note */}
        <div className="bg-slate-900/60 rounded-lg p-2.5 mb-2 flex items-start gap-2 border border-slate-800 text-[11px] text-slate-400">
          <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          <span>
            {isInviteMode
              ? "Aucun jeton n'est prélevé lors de l'envoi de l'invitation."
              : "Règle de jeu : aucun jeton n'est prélevé avant votre confirmation."}
          </span>
        </div>

        {isInviteMode && (
          <div className="p-2 rounded-lg bg-cyan-950/60 border border-cyan-800/60 text-[10px] text-cyan-300 font-medium mb-4 text-center">
            Duel amical : les jetons ne sont pas encore échangés en duel en ligne.
          </div>
        )}

        {/* Balance Warning */}
        {!hasEnoughTokens && (
          <div className="mb-4 p-2.5 rounded-xl bg-red-950/60 border border-red-500/50 flex items-center gap-2 text-xs text-red-300">
            <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
            <span>Solde insuffisant pour cette mise. Diminuez le montant ou rechargez votre solde.</span>
          </div>
        )}

        {/* Submission Error */}
        {errorMessage && (
          <div className="mb-4 p-2.5 rounded-xl bg-red-950/60 border border-red-500/50 flex items-center gap-2 text-xs text-red-300">
            <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* Action Buttons */}
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onCancel}
            className="w-full py-2.5 rounded-xl text-xs font-semibold text-slate-300 bg-slate-800 hover:bg-slate-700 border border-slate-700 transition disabled:opacity-40"
          >
            ANNULER
          </button>
          <button
            type="button"
            disabled={!hasEnoughTokens || isSubmitting}
            onClick={() => onConfirm(opponent, selectedGame, stake, selectedVariant, selectedTheme)}
            className="w-full py-2.5 rounded-xl font-display font-bold text-xs uppercase tracking-wider bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white shadow-lg shadow-cyan-500/20 disabled:opacity-40 disabled:cursor-not-allowed transition active:scale-98 flex items-center justify-center gap-1.5"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>ENVOI...</span>
              </>
            ) : (
              <span>CONFIRMER LE DÉFI</span>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
