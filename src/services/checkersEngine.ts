export type CheckersColor = 'w' | 'b'; // 'w' = white (1,3), 'b' = black (2,4)

export interface CheckersMove {
  from: number; // index 0..(N*N-1)
  to: number;
  path: number[]; // indices visited (for multi-jumps)
  captured: number[]; // indices of captured pieces
  isJump: boolean;
  notation: string;
}

export function getCheckersEmptyBoard(variant: 8 | 10): string {
  const size = variant * variant;
  return '0'.repeat(size);
}

export function getCheckersStartingBoard(variant: 8 | 10): string {
  const size = variant * variant;
  const boardArr = new Array(size).fill('0');
  const rows = variant;
  const cols = variant;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if ((r + c) % 2 === 1) {
        const idx = r * cols + c;
        if (variant === 8) {
          if (r < 3) boardArr[idx] = '2'; // Black man
          else if (r > 4) boardArr[idx] = '1'; // White man
        } else {
          if (r < 4) boardArr[idx] = '2';
          else if (r > 5) boardArr[idx] = '1';
        }
      }
    }
  }
  return boardArr.join('');
}

function isWhitePiece(p: string): boolean {
  return p === '1' || p === '3';
}

function isBlackPiece(p: string): boolean {
  return p === '2' || p === '4';
}

function isKingPiece(p: string): boolean {
  return p === '3' || p === '4';
}

function isSameColor(p1: string, p2: string): boolean {
  if (p1 === '0' || p2 === '0') return false;
  return (isWhitePiece(p1) && isWhitePiece(p2)) || (isBlackPiece(p1) && isBlackPiece(p2));
}

export function getLegalMoves(board: string, variant: 8 | 10, turn: CheckersColor): CheckersMove[] {
  const cols = variant;
  const size = variant * variant;
  const boardArr = board.split('');
  const allJumps: CheckersMove[] = [];
  const allSteps: CheckersMove[] = [];

  const isMyPiece = (p: string) => (turn === 'w' ? isWhitePiece(p) : isBlackPiece(p));
  const isEnemyPiece = (p: string) => (turn === 'w' ? isBlackPiece(p) : isWhitePiece(p));

  // Find all jumps recursively (supporting multi-jumps)
  const findJumpsFrom = (
    currIdx: number,
    currentBoard: string[],
    path: number[],
    capturedSoFar: number[],
    isKing: boolean
  ): CheckersMove[] => {
    const jumps: CheckersMove[] = [];
    const r = Math.floor(currIdx / cols);
    const c = currIdx % cols;
    const piece = currentBoard[currIdx];

    const dirs = [-1, 1];
    for (const dr of dirs) {
      for (const dc of dirs) {
        if (!isKing) {
          // Man jump: exactly 1 step over enemy to 1 empty step beyond
          const midR = r + dr;
          const midC = c + dc;
          const targetR = r + 2 * dr;
          const targetC = c + 2 * dc;

          if (targetR >= 0 && targetR < variant && targetC >= 0 && targetC < variant) {
            const midIdx = midR * cols + midC;
            const targetIdx = targetR * cols + targetC;
            const midPiece = currentBoard[midIdx];
            const targetPiece = currentBoard[targetIdx];

            if (midPiece !== '0' && isEnemyPiece(midPiece) && targetPiece === '0' && !capturedSoFar.includes(midIdx)) {
              // Valid jump step
              const nextBoard = [...currentBoard];
              nextBoard[currIdx] = '0';
              nextBoard[midIdx] = '0';
              const becomesKingLoc = isKing || (turn === 'w' && targetR === 0) || (turn === 'b' && targetR === variant - 1);
              nextBoard[targetIdx] = becomesKingLoc ? (turn === 'w' ? '3' : '4') : piece;

              const nextCaptured = [...capturedSoFar, midIdx];
              const nextPath = [...path, targetIdx];

              // If promoted to king during jump, stop or continue as king? Standard rules: man promoted during jump stops.
              if (!isKing && becomesKingLoc) {
                jumps.push({
                  from: path[0],
                  to: targetIdx,
                  path: nextPath,
                  captured: nextCaptured,
                  isJump: true,
                  notation: '',
                });
              } else {
                // Try further jumps
                const subJumps = findJumpsFrom(targetIdx, nextBoard, nextPath, nextCaptured, isKing || becomesKingLoc);
                if (subJumps.length > 0) {
                  jumps.push(...subJumps);
                } else {
                  jumps.push({
                    from: path[0],
                    to: targetIdx,
                    path: nextPath,
                    captured: nextCaptured,
                    isJump: true,
                    notation: '',
                  });
                }
              }
            }
          }
        } else {
          // King jump: flying king jump across empty squares, over an enemy piece, landing on empty square(s) beyond
          let step = 1;
          while (true) {
            const midR = r + dr * step;
            const midC = c + dc * step;
            if (midR < 0 || midR >= variant || midC < 0 || midC >= variant) break;
            const midIdx = midR * cols + midC;
            const midPiece = currentBoard[midIdx];

            if (midPiece !== '0') {
              if (isEnemyPiece(midPiece) && !capturedSoFar.includes(midIdx)) {
                // Check landing squares beyond midPiece
                let landStep = 1;
                while (true) {
                  const landR = midR + dr * landStep;
                  const landC = midC + dc * landStep;
                  if (landR < 0 || landR >= variant || landC < 0 || landC >= variant) break;
                  const landIdx = landR * cols + landC;
                  const landPiece = currentBoard[landIdx];

                  if (landPiece === '0') {
                    const nextBoard = [...currentBoard];
                    nextBoard[currIdx] = '0';
                    nextBoard[midIdx] = '0';
                    nextBoard[landIdx] = piece;

                    const nextCaptured = [...capturedSoFar, midIdx];
                    const nextPath = [...path, landIdx];

                    const subJumps = findJumpsFrom(landIdx, nextBoard, nextPath, nextCaptured, true);
                    if (subJumps.length > 0) {
                      jumps.push(...subJumps);
                    } else {
                      jumps.push({
                        from: path[0],
                        to: landIdx,
                        path: nextPath,
                        captured: nextCaptured,
                        isJump: true,
                        notation: '',
                      });
                    }
                  } else {
                    break; // blocked by piece
                  }
                  landStep++;
                }
              }
              break; // blocked by piece
            }
            step++;
          }
        }
      }
    }
    return jumps;
  };

  for (let i = 0; i < size; i++) {
    const p = boardArr[i];
    if (isMyPiece(p)) {
      const r = Math.floor(i / cols);
      const c = i % cols;
      const isKing = isKingPiece(p);

      // 1. Check jumps
      const jumps = findJumpsFrom(i, boardArr, [i], [], isKing);
      allJumps.push(...jumps);

      // 2. Check steps (only if no jumps anywhere yet, or checked later)
      if (!isKing) {
        // Man steps: forward diagonal 1 step
        const forwardDirs = turn === 'w' ? [-1] : [1];
        for (const dr of forwardDirs) {
          for (const dc of [-1, 1]) {
            const nr = r + dr;
            const nc = c + dc;
            if (nr >= 0 && nr < variant && nc >= 0 && nc < variant) {
              const targetIdx = nr * cols + nc;
              if (boardArr[targetIdx] === '0') {
                allSteps.push({
                  from: i,
                  to: targetIdx,
                  path: [i, targetIdx],
                  captured: [],
                  isJump: false,
                  notation: '',
                });
              }
            }
          }
        }
      } else {
        // King steps: any diagonal empty squares
        const dirs = [-1, 1];
        for (const dr of dirs) {
          for (const dc of dirs) {
            let step = 1;
            while (true) {
              const nr = r + dr * step;
              const nc = c + dc * step;
              if (nr < 0 || nr >= variant || nc < 0 || nc >= variant) break;
              const targetIdx = nr * cols + nc;
              if (boardArr[targetIdx] === '0') {
                allSteps.push({
                  from: i,
                  to: targetIdx,
                  path: [i, targetIdx],
                  captured: [],
                  isJump: false,
                  notation: '',
                });
              } else {
                break;
              }
              step++;
            }
          }
        }
      }
    }
  }

  // Mandatory capture rule: if any jumps exist, return ONLY jumps
  // Furthermore, rule requires longest capture if multiple choices:
  if (allJumps.length > 0) {
    let maxCapturedCount = 0;
    for (const j of allJumps) {
      if (j.captured.length > maxCapturedCount) {
        maxCapturedCount = j.captured.length;
      }
    }
    const longestJumps = allJumps.filter((j) => j.captured.length === maxCapturedCount);
    // Format notation for jumps
    for (const j of longestJumps) {
      j.notation = [j.from + 1, ...j.path.map(p => p + 1)].join('x');
    }
    return longestJumps;
  }

  for (const s of allSteps) {
    s.notation = `${s.from + 1}-${s.to + 1}`;
  }
  return allSteps;
}

export function executeMove(board: string, variant: 8 | 10, move: CheckersMove): { nextBoard: string; notation: string } {
  const boardArr = board.split('');
  const cols = variant;
  const piece = boardArr[move.from];
  boardArr[move.from] = '0';

  for (const capIdx of move.captured) {
    boardArr[capIdx] = '0';
  }

  const destIdx = move.to;
  const destR = Math.floor(destIdx / cols);
  const isKing = isKingPiece(piece);
  const promotes = !isKing && ((isWhitePiece(piece) && destR === 0) || (isBlackPiece(piece) && destR === variant - 1));

  boardArr[destIdx] = promotes ? (isWhitePiece(piece) ? '3' : '4') : piece;

  return {
    nextBoard: boardArr.join(''),
    notation: move.notation,
  };
}

export function chooseCheckersAiMove(board: string, variant: 8 | 10, turn: CheckersColor, level: number = 5): CheckersMove | null {
  const legalMoves = getLegalMoves(board, variant, turn);
  if (legalMoves.length === 0) return null;

  const probability = Math.min(1.0, Math.max(0.1, level * 0.1));

  // Prioritize captures (jumps), then random among best
  const jumps = legalMoves.filter(m => m.isJump);
  const candidates = jumps.length > 0 ? jumps : legalMoves;

  if (Math.random() > probability) {
    const randomIndex = Math.floor(Math.random() * candidates.length);
    return candidates[randomIndex];
  }

  return candidates[0];
}
