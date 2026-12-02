export const CONNECT4_ROWS = 6;
export const CONNECT4_COLS = 7;
export const CONNECT4_EMPTY_BOARD = '0'.repeat(CONNECT4_ROWS * CONNECT4_COLS);

export type Connect4Cell = '0' | '1' | '2';

/**
 * Retourne le contenu d'une case (colonne c: 0..6, ligne r: 0..5 avec r = 0 en bas).
 */
export function getConnect4Cell(board: string, r: number, c: number): Connect4Cell {
  if (r < 0 || r >= CONNECT4_ROWS || c < 0 || c >= CONNECT4_COLS) return '0';
  const ch = board[r * CONNECT4_COLS + c];
  if (ch === '1' || ch === '2') return ch;
  return '0';
}

/**
 * Retourne l'indice de la ligne la plus basse libre dans la colonne c (0..6), ou null si pleine.
 */
export function getDropRow(board: string, col: number): number | null {
  if (col < 0 || col >= CONNECT4_COLS) return null;
  for (let r = 0; r < CONNECT4_ROWS; r++) {
    if (getConnect4Cell(board, r, col) === '0') {
      return r;
    }
  }
  return null;
}

/**
 * Pose un pion ('1' ou '2') dans la colonne col et retourne la nouvelle grille + ligne d'atterrissage.
 */
export function dropPiece(
  board: string,
  col: number,
  piece: '1' | '2'
): { nextBoard: string; row: number } | null {
  const row = getDropRow(board, col);
  if (row === null) return null;
  const idx = row * CONNECT4_COLS + col;
  const chars = board.padEnd(42, '0').slice(0, 42).split('');
  chars[idx] = piece;
  return { nextBoard: chars.join(''), row };
}

/**
 * Retourne les colonnes (0..6) ayant au moins une case libre.
 */
export function getValidColumns(board: string): number[] {
  const cols: number[] = [];
  for (let c = 0; c < CONNECT4_COLS; c++) {
    if (getDropRow(board, c) !== null) {
      cols.push(c);
    }
  }
  return cols;
}

/**
 * Vérifie si le pion ('1' ou '2') a 4 pions alignés (horizontal, vertical ou diagonal).
 * Retourne les 4 coordonnées [r, c] gagnantes, ou null sinon.
 */
export function findWinningCells(
  board: string,
  piece: '1' | '2'
): Array<[number, number]> | null {
  const directions: Array<[number, number]> = [
    [0, 1],  // horizontal
    [1, 0],  // vertical
    [1, 1],  // diagonal /
    [1, -1], // diagonal \
  ];

  for (let r = 0; r < CONNECT4_ROWS; r++) {
    for (let c = 0; c < CONNECT4_COLS; c++) {
      if (getConnect4Cell(board, r, c) !== piece) continue;

      for (const [dr, dc] of directions) {
        const cells: Array<[number, number]> = [[r, c]];
        for (let step = 1; step < 4; step++) {
          const nr = r + dr * step;
          const nc = c + dc * step;
          if (getConnect4Cell(board, nr, nc) === piece) {
            cells.push([nr, nc]);
          } else {
            break;
          }
        }
        if (cells.length === 4) {
          return cells;
        }
      }
    }
  }

  return null;
}

/**
 * Choix du coup de l'ordinateur en entraînement :
 * - la première colonne qui fait gagner l'ordinateur ('2'),
 * - sinon la première colonne qui bloque une victoire immédiate du joueur ('1'),
 * - sinon une colonne au hasard parmi les colonnes valides.
 */
export function chooseConnect4AiColumn(board: string): number | null {
  const validCols = getValidColumns(board);
  if (validCols.length === 0) return null;

  // 1. Première colonne qui gagne pour l'ordinateur ('2')
  for (const col of validCols) {
    const res = dropPiece(board, col, '2');
    if (res && findWinningCells(res.nextBoard, '2')) {
      return col;
    }
  }

  // 2. Première colonne qui bloque une victoire immédiate du joueur ('1')
  for (const col of validCols) {
    const res = dropPiece(board, col, '1');
    if (res && findWinningCells(res.nextBoard, '1')) {
      return col;
    }
  }

  // 3. Sinon, colonne au hasard parmi les colonnes valides
  return validCols[Math.floor(Math.random() * validCols.length)];
}
