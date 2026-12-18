import React, { useState } from 'react';
import { Swords, Zap, Users, Shield, ArrowRight, Flame, Award, UserCheck, LayoutGrid, Crown } from 'lucide-react';
import { Opponent, GameType, UserProfile } from '../types';
import { ResumableMatchBanner } from '../components/ResumableMatchBanner';

interface ArenaViewProps {
  userProfile: UserProfile;
  opponents: Opponent[];
  resumableOpponentPseudo?: string | null;
  resumableLeftAtMs?: number | null;
  resumableLeftBy?: string | null;
  currentUserId?: string;
  onResumeMatch?: () => void;
  onResignActiveMatch?: () => void;
  onClaimVictory?: () => void;
  onOpenChallenge: (opponent: Opponent, gameType: GameType) => void;
  onStartTraining: (gameType: GameType, level: number, variant?: 8 | 10) => void;
  onGoToLobby: () => void;
}

export const ArenaView: React.FC<ArenaViewProps> = ({
  userProfile,
  opponents,
  resumableOpponentPseudo,
  resumableLeftAtMs,
  resumableLeftBy,
  currentUserId,
  onResumeMatch,
  onResignActiveMatch,
  onClaimVictory,
  onOpenChallenge,
  onStartTraining,
  onGoToLobby,
}) => {
  const [showCheckersVariantModal, setShowCheckersVariantModal] = useState<boolean>(false);
  const [trainingLevelModal, setTrainingLevelModal] = useState<{ gameType: GameType; variant?: 8 | 10 } | null>(null);
  // Real registered opponents
  const quickOpponents = opponents.slice(0, 3);

  return (
    <div className="w-full max-w-md mx-auto p-3.5 space-y-4 pb-24">
      {resumableOpponentPseudo && onResumeMatch && onResignActiveMatch && (
        <ResumableMatchBanner
          opponentPseudo={resumableOpponentPseudo}
          leftAtMs={resumableLeftAtMs || null}
          leftBy={resumableLeftBy || null}
          currentUserId={currentUserId || ''}
          onResume={onResumeMatch}
          onResign={onResignActiveMatch}
          onClaimVictory={onClaimVictory || (() => {})}
        />
      )}

      {/* Hero Banner: E-Sport Battle Arena */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#101b33] via-[#0c1322] to-[#090d16] border border-cyan-500/30 p-4 shadow-xl">
        {/* Glow ambient background */}
        <div className="absolute -top-12 -right-12 w-44 h-44 bg-cyan-500/10 rounded-full blur-2xl pointer-events-none" />
        <div className="absolute -bottom-10 -left-10 w-36 h-36 bg-blue-600/10 rounded-full blur-xl pointer-events-none" />

        <div className="relative z-10">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[10px] uppercase font-bold tracking-widest text-cyan-400 bg-cyan-950/80 border border-cyan-800/80 px-2 py-0.5 rounded">
              SAISON COMPÉTITIVE 2026
            </span>
            <span className="flex items-center gap-1 text-[11px] font-semibold text-emerald-400">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
              En direct
            </span>
          </div>

          <h2 className="font-display font-black text-2xl text-white tracking-wider leading-tight mb-1">
            ARÈNE OFFICIELLE
          </h2>
          <p className="text-xs text-slate-300 leading-relaxed mb-3">
            Entraîne-toi contre l'ordinateur ou défie un vrai joueur depuis le Lobby.
          </p>

          {/* Quick Metrics */}
          <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-800/80 text-xs">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-cyan-950/80 border border-cyan-800/50 flex items-center justify-center text-cyan-400">
                <Users className="w-4 h-4" />
              </div>
              <div>
                <span className="text-[10px] text-slate-400 block">Joueurs inscrits</span>
                <span className="font-display font-bold text-white">
                  {opponents.length + 1} joueur{opponents.length > 0 ? 's' : ''}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-amber-950/80 border border-amber-800/50 flex items-center justify-center text-amber-400">
                <Award className="w-4 h-4" />
              </div>
              <div>
                <span className="text-[10px] text-slate-400 block">Votre Solde</span>
                <span className="font-display font-bold text-amber-300">
                  {userProfile.tokens.toLocaleString('fr-FR')} ₿
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Featured Games Section */}
      <div>
        <div className="flex items-center justify-between mb-2.5 px-0.5">
          <h3 className="font-display font-bold text-sm text-white uppercase tracking-wider flex items-center gap-1.5">
            <Flame className="w-4 h-4 text-cyan-400" />
            Disciplines de combat
          </h3>
          <span className="text-[11px] text-slate-400">3 jeux officiels</span>
        </div>

        <div className="space-y-3">
          {/* GAME 1: ÉCHECS */}
          <div className="rounded-2xl bg-gradient-to-br from-[#121b30] to-[#0c1424] border border-slate-700/80 hover:border-cyan-500/50 transition-all p-4 shadow-lg group">
            <div className="flex items-start justify-between gap-3 mb-2.5">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-blue-600 to-cyan-500 flex items-center justify-center shadow-lg shadow-cyan-500/20 ring-1 ring-cyan-300/30">
                  <Swords className="w-6 h-6 text-white" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h4 className="font-display font-bold text-lg text-white">
                      ÉCHECS
                    </h4>
                    <span className="text-[10px] font-semibold text-cyan-300 px-1.5 py-0.2 bg-cyan-950/70 border border-cyan-800 rounded">
                      RÈGLES FIDE
                    </span>
                  </div>
                  <p className="text-xs text-slate-400">
                    Plateau officiel · Déplacements légaux · Échec et mat
                  </p>
                </div>
              </div>
            </div>

            <p className="text-xs text-slate-300 mb-3 leading-relaxed">
              Affronte l'intelligence artificielle sur un véritable échiquier tactile.
            </p>

            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-800/80">
              <button
                onClick={() => setTrainingLevelModal({ gameType: 'chess' })}
                className="flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-xl text-xs font-display font-bold text-white bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 shadow-md shadow-cyan-500/20 transition active:scale-95"
              >
                <span>S'entraîner</span>
              </button>
              <button
                onClick={onGoToLobby}
                className="flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-xl text-xs font-display font-bold text-cyan-300 bg-slate-800 hover:bg-slate-700 border border-slate-700 transition active:scale-95"
              >
                <span>Défier un joueur</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>



          {/* GAME 3: PUISSANCE 4 */}
          <div className="rounded-2xl bg-gradient-to-br from-[#121b30] to-[#0c1424] border border-slate-700/80 hover:border-cyan-500/50 transition-all p-4 shadow-lg group">
            <div className="flex items-start justify-between gap-3 mb-2.5">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center shadow-lg shadow-emerald-500/20 ring-1 ring-emerald-300/30">
                  <LayoutGrid className="w-6 h-6 text-white" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h4 className="font-display font-bold text-lg text-white">
                      PUISSANCE 4
                    </h4>
                    <span className="text-[10px] font-semibold text-emerald-300 px-1.5 py-0.2 bg-emerald-950/70 border border-emerald-800 rounded">
                      GRILLE 7×6
                    </span>
                  </div>
                  <p className="text-xs text-slate-400">
                    Alignement de 4 pions · Tactique · Temps réel
                  </p>
                </div>
              </div>
            </div>

            <p className="text-xs text-slate-300 mb-3 leading-relaxed">
              Affronte l'ordinateur ou défie un joueur pour aligner 4 pions avant ton adversaire.
            </p>

            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-800/80">
              <button
                onClick={() => onStartTraining('connect4', 5)}
                className="flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-xl text-xs font-display font-bold text-white bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-400 hover:to-teal-500 shadow-md shadow-emerald-500/20 transition active:scale-95"
              >
                <span>S'entraîner</span>
              </button>
              <button
                onClick={onGoToLobby}
                className="flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-xl text-xs font-display font-bold text-emerald-300 bg-slate-800 hover:bg-slate-700 border border-slate-700 transition active:scale-95"
              >
                <span>Défier un joueur</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* GAME 4: DAMES */}
          <div className="rounded-2xl bg-gradient-to-br from-[#121b30] to-[#0c1424] border border-slate-700/80 hover:border-cyan-500/50 transition-all p-4 shadow-lg group">
            <div className="flex items-start justify-between gap-3 mb-2.5">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-amber-600 to-amber-800 flex items-center justify-center shadow-lg shadow-amber-600/20 ring-1 ring-amber-300/30">
                  <Crown className="w-6 h-6 text-white" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h4 className="font-display font-bold text-lg text-white">
                      DAMES
                    </h4>
                    <span className="text-[10px] font-semibold text-amber-300 px-1.5 py-0.2 bg-amber-950/70 border border-amber-800 rounded">
                      8×8 & 10×10
                    </span>
                  </div>
                  <p className="text-xs text-slate-400">
                    Prise obligatoire · Dames volantes · Stratégie
                  </p>
                </div>
              </div>
            </div>

            <p className="text-xs text-slate-300 mb-3 leading-relaxed">
              Affronte l'ordinateur ou un joueur aux Dames classiques (8×8) ou internationales (10×10).
            </p>

            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-800/80">
              <button
                onClick={() => setShowCheckersVariantModal(true)}
                className="flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-xl text-xs font-display font-bold text-white bg-gradient-to-r from-amber-600 to-amber-700 hover:from-amber-500 hover:to-amber-600 shadow-md shadow-amber-600/20 transition active:scale-95"
              >
                <span>S'entraîner</span>
              </button>
              <button
                onClick={onGoToLobby}
                className="flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-xl text-xs font-display font-bold text-amber-300 bg-slate-800 hover:bg-slate-700 border border-slate-700 transition active:scale-95"
              >
                <span>Défier un joueur</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Checkers Variant Choice Modal for Training */}
      {showCheckersVariantModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 animate-in fade-in duration-150">
          <div className="w-full max-w-sm bg-[#0d1322] border border-amber-500/40 rounded-2xl p-5 shadow-2xl text-center">
            <h3 className="font-display font-bold text-lg text-white mb-2">
              CHOISIR LA VARIANTE DES DAMES
            </h3>
            <p className="text-xs text-slate-400 mb-4">
              Sélectionne le format du plateau pour l'entraînement contre l'ordinateur :
            </p>
            <div className="grid grid-cols-2 gap-2.5 mb-4">
              <button
                type="button"
                onClick={() => {
                  setShowCheckersVariantModal(false);
                  setTrainingLevelModal({ gameType: 'checkers', variant: 8 });
                }}
                className="py-3 px-3 rounded-xl text-xs font-bold text-white bg-amber-600 hover:bg-amber-500 transition shadow-md"
              >
                8×8 Classique
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowCheckersVariantModal(false);
                  setTrainingLevelModal({ gameType: 'checkers', variant: 10 });
                }}
                className="py-3 px-3 rounded-xl text-xs font-bold text-white bg-amber-700 hover:bg-amber-600 transition shadow-md"
              >
                10×10 International
              </button>
            </div>
            <button
              type="button"
              onClick={() => setShowCheckersVariantModal(false)}
              className="w-full py-2 rounded-xl text-xs font-semibold text-slate-300 bg-slate-800 hover:bg-slate-700 border border-slate-700 transition"
            >
              Annuler
            </button>
          </div>
        </div>
      )}

      {/* Training Level Selection Modal */}
      {trainingLevelModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 animate-in fade-in duration-150">
          <div className="w-full max-w-sm bg-[#0d1322] border border-cyan-500/40 rounded-2xl p-5 shadow-2xl text-center max-h-[90vh] overflow-y-auto">
            <h3 className="font-display font-bold text-lg text-white mb-1">
              NIVEAU DE L'ORDINATEUR
            </h3>
            <p className="text-xs text-slate-400 mb-4">
              Choisis le niveau d'intelligence artificielle :
            </p>
            <div className="grid grid-cols-2 gap-2 mb-4">
              {[
                { level: 1, label: 'Niveau 1', sub: 'Débutant (10%)' },
                { level: 2, label: 'Niveau 2', sub: 'Facile (20%)' },
                { level: 3, label: 'Niveau 3', sub: '30%' },
                { level: 4, label: 'Niveau 4', sub: '40%' },
                { level: 5, label: 'Niveau 5', sub: 'Moyen (50%)' },
                { level: 6, label: 'Niveau 6', sub: '60%' },
                { level: 7, label: 'Niveau 7', sub: 'Difficile (70%)' },
                { level: 8, label: 'Niveau 8', sub: '80%' },
                { level: 9, label: 'Niveau 9', sub: 'Expert (90%)' },
                { level: 10, label: 'Niveau 10', sub: 'Maître (100%)' },
              ].map((item) => (
                <button
                  key={item.level}
                  type="button"
                  onClick={() => {
                    const gt = trainingLevelModal.gameType;
                    const v = trainingLevelModal.variant;
                    setTrainingLevelModal(null);
                    onStartTraining(gt, item.level, v);
                  }}
                  className="py-2.5 px-3 rounded-xl text-left bg-slate-800/80 hover:bg-cyan-600/30 border border-slate-700 hover:border-cyan-500 transition group"
                >
                  <div className="font-display font-bold text-xs text-white group-hover:text-cyan-300">
                    {item.label}
                  </div>
                  <div className="text-[10px] text-slate-400">{item.sub}</div>
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setTrainingLevelModal(null)}
              className="w-full py-2 rounded-xl text-xs font-semibold text-slate-300 bg-slate-800 hover:bg-slate-700 border border-slate-700 transition"
            >
              Annuler
            </button>
          </div>
        </div>
      )}

      {/* Real Players in Lobby Carousel */}
      <div>
        <div className="flex items-center justify-between mb-2.5 px-0.5">
          <h3 className="font-display font-bold text-sm text-white uppercase tracking-wider flex items-center gap-1.5">
            <UserCheck className="w-4 h-4 text-emerald-400" />
            Compétiteurs du Lobby
          </h3>
          <button
            onClick={onGoToLobby}
            className="text-xs text-cyan-400 hover:text-cyan-300 font-semibold flex items-center gap-0.5"
          >
            Voir tout le Lobby
            <ArrowRight className="w-3 h-3" />
          </button>
        </div>

        {quickOpponents.length > 0 ? (
          <div className="grid grid-cols-3 gap-2">
            {quickOpponents.map((opp) => (
              <div
                key={opp.id}
                className="bg-[#131b2e] border border-slate-700/70 rounded-xl p-2.5 text-center flex flex-col items-center justify-between hover:border-cyan-500/40 transition"
              >
                <div className="relative mb-1.5">
                  {opp.avatar ? (
                    <img
                      src={opp.avatar}
                      alt={opp.name}
                      className="w-11 h-11 rounded-full object-cover ring-2 ring-slate-700"
                    />
                  ) : (
                    <div className="w-11 h-11 rounded-full bg-gradient-to-tr from-cyan-600 to-blue-700 flex items-center justify-center font-display font-bold text-xs text-white ring-2 ring-slate-700">
                      {opp.name.charAt(0).toUpperCase()}
                    </div>
                  )}
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 absolute bottom-0 right-0 ring-2 ring-[#131b2e]"></span>
                </div>
                <h5 className="font-display font-bold text-xs text-white truncate w-full">
                  {opp.name}
                </h5>
                <span className="text-[10px] text-slate-400 mb-2">
                  Niv.{opp.level} · {opp.chessElo}
                </span>
                <button
                  onClick={() => onOpenChallenge(opp, 'chess')}
                  className="w-full py-1 rounded-md text-[10px] font-display font-bold text-white bg-slate-800 hover:bg-cyan-600 transition"
                >
                  Défier
                </button>
              </div>
            ))}
          </div>
        ) : (
          <div className="bg-[#131b2e]/60 border border-slate-800 rounded-xl p-3 text-center">
            <p className="text-xs text-slate-300 mb-1">Aucun autre joueur inscrit pour le moment.</p>
            <p className="text-[11px] text-slate-400">
              Tous les nouveaux inscrits apparaissent ici automatiquement en temps réel !
            </p>
          </div>
        )}
      </div>

      {/* Clean player-facing rules and virtual tokens notice */}
      <div className="bg-[#0b101c] border border-slate-800 rounded-xl p-3 text-[11px] text-slate-400 space-y-1">
        <div className="flex items-center gap-1.5 text-slate-300 font-semibold">
          <Shield className="w-3.5 h-3.5 text-cyan-400" />
          <span>Règles de jeu & Jetons virtuels</span>
        </div>
        <p>
          Tous les jetons sont 100 % virtuels et destinés exclusivement aux compétitions et classements de l'arène.
        </p>
      </div>
    </div>
  );
};
