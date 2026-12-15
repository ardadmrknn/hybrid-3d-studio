/**
 * Pure TypeScript Quadrix 10x20 SRS Tetris engine.
 * Rules & kick tables mirror Quadrix (`constants.py`, `pieces.py`, `board.py`):
 * 7-bag randomizer, SRS+ I wall kicks, 500ms lock delay, Ghost projection, Hold, 3-Next.
 */

export type TetrominoKey = 'i' | 'o' | 't' | 's' | 'z' | 'j' | 'l';
export type GameStatus = 'ready' | 'playing' | 'paused' | 'gameover';

export const BOARD_COLS = 10;
export const BOARD_ROWS = 20;
const HIDDEN_ROWS = 2;
const TOTAL_ROWS = BOARD_ROWS + HIDDEN_ROWS;
const LOCK_DELAY_MS = 500;
const MAX_LOCK_RESETS = 15;
const CLEAR_FLASH_MS = 180;

const ALL_KEYS: readonly TetrominoKey[] = ['i', 'o', 't', 's', 'z', 'j', 'l'];

function normalizeSeed(seed: number): number {
  if (!Number.isFinite(seed)) return 0x6d2b79f5;
  return Math.trunc(seed) >>> 0;
}

// Base spawn shapes in local (x, y) where +y is DOWN (matching Quadrix pieces.py)
const BASE_SHAPES: Record<TetrominoKey, number[][]> = {
  i: [
    [0, 0, 0, 0],
    [1, 1, 1, 1],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ],
  o: [
    [1, 1],
    [1, 1],
  ],
  t: [
    [0, 1, 0],
    [1, 1, 1],
    [0, 0, 0],
  ],
  s: [
    [0, 1, 1],
    [1, 1, 0],
    [0, 0, 0],
  ],
  z: [
    [1, 1, 0],
    [0, 1, 1],
    [0, 0, 0],
  ],
  j: [
    [1, 0, 0],
    [1, 1, 1],
    [0, 0, 0],
  ],
  l: [
    [0, 0, 1],
    [1, 1, 1],
    [0, 0, 0],
  ],
};

// SRS wall-kick offsets (dx, dy where +y is DOWN)
const SRS_KICKS_NORMAL: Record<string, readonly [number, number][]> = {
  '0>1': [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
  '1>0': [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
  '1>2': [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
  '2>1': [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
  '2>3': [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
  '3>2': [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
  '3>0': [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
  '0>3': [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
};

const SRS_KICKS_I_PLUS: Record<string, readonly [number, number][]> = {
  '0>1': [[0, 0], [1, 0], [-2, 0], [-2, 1], [1, -2]],
  '1>0': [[0, 0], [-1, 0], [2, 0], [-1, 2], [2, -1]],
  '1>2': [[0, 0], [-1, 0], [2, 0], [-1, -2], [2, 1]],
  '2>1': [[0, 0], [-2, 0], [1, 0], [-2, -1], [1, 2]],
  '2>3': [[0, 0], [2, 0], [-1, 0], [2, -1], [-1, 2]],
  '3>2': [[0, 0], [1, 0], [-2, 0], [1, -2], [-2, 1]],
  '3>0': [[0, 0], [1, 0], [-2, 0], [1, 2], [-2, -1]],
  '0>3': [[0, 0], [-1, 0], [2, 0], [2, 1], [-1, -2]],
};

function rotateMatrix(mat: number[][], dir: 1 | -1): number[][] {
  const n = mat.length;
  const out: number[][] = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (dir === 1) {
        out[c][n - 1 - r] = mat[r][c];
      } else {
        out[n - 1 - c][r] = mat[r][c];
      }
    }
  }
  return out;
}

function getLevelFallIntervalMs(level: number): number {
  const lvl = Math.max(1, Math.floor(level));
  if (lvl <= 20) {
    return Math.max(150, Math.round(800 - ((lvl - 1) / 19) * 650));
  }
  if (lvl <= 30) {
    return Math.max(125, Math.round(150 - ((lvl - 20) / 10) * 25));
  }
  return Math.max(100, 125 - (lvl - 30));
}

export interface ActivePieceState {
  key: TetrominoKey;
  x: number;
  y: number;
  rotation: number;
  matrix: number[][];
}

export interface TetrisSnapshot {
  status: GameStatus;
  score: number;
  level: number;
  lines: number;
  combo: number;
  /** Visible 20x10 board rows (row 0 = top visible, row 19 = bottom). */
  grid: (TetrominoKey | null)[][];
  activeCells: { col: number; row: number; key: TetrominoKey }[];
  ghostCells: { col: number; row: number; key: TetrominoKey }[];
  holdPiece: TetrominoKey | null;
  nextQueue: TetrominoKey[];
  clearingRows: number[];
  clearFlashProgress: number;
}

export class QuadrixTetrisEngine {
  private grid: (TetrominoKey | null)[][] = [];
  private bag: TetrominoKey[] = [];
  private nextQueue: TetrominoKey[] = [];
  private active: ActivePieceState | null = null;
  private holdPiece: TetrominoKey | null = null;
  private canHold = true;
  private status: GameStatus = 'ready';
  private score = 0;
  private level = 1;
  private lines = 0;
  private combo = -1;
  private fallAccumMs = 0;
  private lockAccumMs = 0;
  private lockResets = 0;
  private clearingRows: number[] = [];
  private clearTimerMs = 0;
  private dirty = true;
  private seed: number | null;
  private randomState = 0;

  constructor(seed?: number) {
    this.seed = seed === undefined ? null : normalizeSeed(seed);
    this.resetToReady();
  }

  public isDirty(): boolean {
    return this.dirty;
  }

  public clearDirty(): void {
    this.dirty = false;
  }

  public getStatus(): GameStatus {
    return this.status;
  }

  public resetToReady(seed?: number | null): void {
    if (seed !== undefined) {
      this.seed = seed === null ? null : normalizeSeed(seed);
    }
    this.randomState = this.seed ?? 0;
    this.grid = Array.from({ length: TOTAL_ROWS }, () =>
      new Array<TetrominoKey | null>(BOARD_COLS).fill(null),
    );
    this.bag = [];
    this.nextQueue = [];
    this.holdPiece = null;
    this.canHold = true;
    this.score = 0;
    this.level = 1;
    this.lines = 0;
    this.combo = -1;
    this.fallAccumMs = 0;
    this.lockAccumMs = 0;
    this.lockResets = 0;
    this.clearingRows = [];
    this.clearTimerMs = 0;
    this.status = 'ready';

    this.refillQueue();
    this.spawnNext();
    this.dirty = true;
  }

  public start(): void {
    if (this.status === 'gameover') {
      this.restart();
      return;
    }
    if (this.status === 'ready' || this.status === 'paused') {
      this.status = 'playing';
      this.dirty = true;
    }
  }

  public pause(): void {
    if (this.status === 'playing') {
      this.status = 'paused';
      this.dirty = true;
    }
  }

  public toggleStartPause(): void {
    if (this.status === 'playing') {
      this.pause();
    } else if (this.status === 'gameover') {
      this.restart();
    } else {
      this.start();
    }
  }

  public restart(seed?: number | null): void {
    this.resetToReady(seed);
    this.status = 'playing';
    this.dirty = true;
  }

  private drawFromBag(): TetrominoKey {
    if (this.bag.length === 0) {
      this.bag = [...ALL_KEYS];
      for (let i = this.bag.length - 1; i > 0; i--) {
        const j = Math.floor(this.random() * (i + 1));
        const tmp = this.bag[i];
        this.bag[i] = this.bag[j];
        this.bag[j] = tmp;
      }
    }
    return this.bag.pop()!;
  }

  private random(): number {
    if (this.seed === null) return Math.random();

    // Mulberry32 keeps seeded replays deterministic without changing the
    // existing unseeded Math.random() path.
    this.randomState = (this.randomState + 0x6d2b79f5) | 0;
    let value = this.randomState;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  }

  private refillQueue(): void {
    while (this.nextQueue.length < 5) {
      this.nextQueue.push(this.drawFromBag());
    }
  }

  private spawnPiece(key: TetrominoKey): boolean {
    const matrix = BASE_SHAPES[key].map((row) => [...row]);
    const width = matrix[0].length;
    const x = Math.floor((BOARD_COLS - width) / 2);
    const y = key === 'i' ? HIDDEN_ROWS - 1 : HIDDEN_ROWS;

    if (!this.canPlace(matrix, x, y)) {
      this.active = { key, x, y, rotation: 0, matrix };
      this.status = 'gameover';
      this.dirty = true;
      return false;
    }
    this.active = { key, x, y, rotation: 0, matrix };
    this.fallAccumMs = 0;
    this.lockAccumMs = 0;
    this.lockResets = 0;
    this.dirty = true;
    return true;
  }

  private spawnNext(): void {
    this.refillQueue();
    const key = this.nextQueue.shift()!;
    this.refillQueue();
    this.canHold = true;
    this.spawnPiece(key);
  }

  private canPlace(matrix: number[][], px: number, py: number): boolean {
    for (let r = 0; r < matrix.length; r++) {
      for (let c = 0; c < matrix[r].length; c++) {
        if (!matrix[r][c]) continue;
        const gx = px + c;
        const gy = py + r;
        if (gx < 0 || gx >= BOARD_COLS || gy >= TOTAL_ROWS) return false;
        if (gy >= 0 && this.grid[gy][gx] !== null) return false;
      }
    }
    return true;
  }

  private isOnGround(): boolean {
    if (!this.active) return false;
    return !this.canPlace(this.active.matrix, this.active.x, this.active.y + 1);
  }

  private noteLockReset(): void {
    if (this.isOnGround() && this.lockResets < MAX_LOCK_RESETS) {
      this.lockAccumMs = 0;
      this.lockResets += 1;
    }
  }

  public move(dx: -1 | 1): boolean {
    if (this.status !== 'playing' || !this.active || this.clearingRows.length > 0) return false;
    if (this.canPlace(this.active.matrix, this.active.x + dx, this.active.y)) {
      this.active.x += dx;
      this.noteLockReset();
      this.dirty = true;
      return true;
    }
    return false;
  }

  public rotate(dir: 1 | -1): boolean {
    if (this.status !== 'playing' || !this.active || this.clearingRows.length > 0) return false;
    if (this.active.key === 'o') return false;

    const fromRot = this.active.rotation;
    const toRot = (fromRot + (dir === 1 ? 1 : 3)) % 4;
    const rotated = rotateMatrix(this.active.matrix, dir);
    const kickKey = `${fromRot}>${toRot}`;
    const kicks =
      this.active.key === 'i'
        ? SRS_KICKS_I_PLUS[kickKey] ?? [[0, 0]]
        : SRS_KICKS_NORMAL[kickKey] ?? [[0, 0]];

    for (const [kx, ky] of kicks) {
      if (this.canPlace(rotated, this.active.x + kx, this.active.y + ky)) {
        this.active.matrix = rotated;
        this.active.x += kx;
        this.active.y += ky;
        this.active.rotation = toRot;
        this.noteLockReset();
        this.dirty = true;
        return true;
      }
    }
    return false;
  }

  public softDrop(): boolean {
    if (this.status !== 'playing' || !this.active || this.clearingRows.length > 0) return false;
    if (this.canPlace(this.active.matrix, this.active.x, this.active.y + 1)) {
      this.active.y += 1;
      this.score += 1;
      this.fallAccumMs = 0;
      this.dirty = true;
      return true;
    }
    return false;
  }

  public hardDrop(): boolean {
    if (this.status !== 'playing' || !this.active || this.clearingRows.length > 0) return false;
    let dropped = 0;
    while (this.canPlace(this.active.matrix, this.active.x, this.active.y + 1)) {
      this.active.y += 1;
      dropped += 1;
    }
    this.score += dropped * 2;
    this.lockActivePiece();
    return true;
  }

  public hold(): boolean {
    if (this.status !== 'playing' || !this.active || !this.canHold || this.clearingRows.length > 0) {
      return false;
    }
    const curKey = this.active.key;
    this.canHold = false;
    if (this.holdPiece === null) {
      this.holdPiece = curKey;
      this.refillQueue();
      const nextKey = this.nextQueue.shift()!;
      this.refillQueue();
      this.spawnPiece(nextKey);
    } else {
      const swapKey = this.holdPiece;
      this.holdPiece = curKey;
      this.spawnPiece(swapKey);
    }
    this.dirty = true;
    return true;
  }

  private lockActivePiece(): void {
    if (!this.active) return;
    const { matrix, x, y, key } = this.active;
    let toppedOut = true;
    for (let r = 0; r < matrix.length; r++) {
      for (let c = 0; c < matrix[r].length; c++) {
        if (!matrix[r][c]) continue;
        const gx = x + c;
        const gy = y + r;
        if (gy >= 0 && gy < TOTAL_ROWS && gx >= 0 && gx < BOARD_COLS) {
          this.grid[gy][gx] = key;
        }
        if (gy >= HIDDEN_ROWS) toppedOut = false;
      }
    }
    this.active = null;
    this.dirty = true;

    if (toppedOut) {
      this.status = 'gameover';
      return;
    }

    const fullRows: number[] = [];
    for (let row = 0; row < TOTAL_ROWS; row++) {
      if (this.grid[row].every((cell) => cell !== null)) {
        fullRows.push(row);
      }
    }

    if (fullRows.length > 0) {
      this.clearingRows = fullRows;
      this.clearTimerMs = CLEAR_FLASH_MS;
    } else {
      this.combo = -1;
      this.spawnNext();
    }
  }

  private finishLineClear(): void {
    const count = this.clearingRows.length;
    if (count > 0) {
      const clearSet = new Set(this.clearingRows);
      const remaining = this.grid.filter((_, idx) => !clearSet.has(idx));
      while (remaining.length < TOTAL_ROWS) {
        remaining.unshift(new Array<TetrominoKey | null>(BOARD_COLS).fill(null));
      }
      this.grid = remaining;
      this.lines += count;
      this.combo += 1;
      const basePts = count === 1 ? 100 : count === 2 ? 300 : count === 3 ? 500 : 800;
      const comboBonus = this.combo > 0 ? this.combo * 50 * this.level : 0;
      this.score += basePts * this.level + comboBonus;
      this.level = Math.floor(this.lines / 10) + 1;
    }
    this.clearingRows = [];
    this.clearTimerMs = 0;
    this.spawnNext();
    this.dirty = true;
  }

  public tick(deltaMs: number): void {
    let remaining = Math.min(120, Math.max(0, deltaMs));

    while (remaining > 0 && this.status === 'playing') {
      if (this.clearingRows.length > 0) {
        const step = Math.min(remaining, this.clearTimerMs);
        this.clearTimerMs -= step;
        remaining -= step;
        this.dirty = true;
        if (this.clearTimerMs <= 0) this.finishLineClear();
        continue;
      }
      if (!this.active) return;

      const fallInterval = getLevelFallIntervalMs(this.level);
      if (this.isOnGround()) {
        const step = Math.min(remaining, LOCK_DELAY_MS - this.lockAccumMs);
        this.lockAccumMs += step;
        this.fallAccumMs = (this.fallAccumMs + step) % fallInterval;
        remaining -= step;
        if (this.lockAccumMs >= LOCK_DELAY_MS) this.lockActivePiece();
        continue;
      }

      this.lockAccumMs = 0;
      // Only time elapsed after the gravity step can count toward locking.
      const untilFall = fallInterval - this.fallAccumMs;
      if (remaining < untilFall) {
        this.fallAccumMs += remaining;
        return;
      }
      remaining -= untilFall;
      this.fallAccumMs = 0;
      this.active.y += 1;
      this.dirty = true;
    }
  }

  public getSnapshot(): TetrisSnapshot {
    const visibleGrid = this.grid.slice(HIDDEN_ROWS);
    const activeCells: { col: number; row: number; key: TetrominoKey }[] = [];
    const ghostCells: { col: number; row: number; key: TetrominoKey }[] = [];

    if (this.active) {
      const { matrix, x, y, key } = this.active;
      let ghostY = y;
      while (this.canPlace(matrix, x, ghostY + 1)) {
        ghostY += 1;
      }

      for (let r = 0; r < matrix.length; r++) {
        for (let c = 0; c < matrix[r].length; c++) {
          if (!matrix[r][c]) continue;
          const col = x + c;
          const visRow = y + r - HIDDEN_ROWS;
          const ghostVisRow = ghostY + r - HIDDEN_ROWS;
          if (visRow >= 0 && visRow < BOARD_ROWS) {
            activeCells.push({ col, row: visRow, key });
          }
          if (ghostVisRow >= 0 && ghostVisRow < BOARD_ROWS) {
            ghostCells.push({ col, row: ghostVisRow, key });
          }
        }
      }
    }

    const visibleClearingRows = this.clearingRows
      .map((r) => r - HIDDEN_ROWS)
      .filter((r) => r >= 0 && r < BOARD_ROWS);

    return {
      status: this.status,
      score: this.score,
      level: this.level,
      lines: this.lines,
      combo: Math.max(0, this.combo),
      grid: visibleGrid,
      activeCells,
      ghostCells,
      holdPiece: this.holdPiece,
      nextQueue: this.nextQueue.slice(0, 3),
      clearingRows: visibleClearingRows,
      clearFlashProgress:
        this.clearingRows.length > 0 ? Math.max(0, this.clearTimerMs / CLEAR_FLASH_MS) : 0,
    };
  }
}

export function getTetrominoPreviewCells(key: TetrominoKey): [number, number][] {
  const mat = BASE_SHAPES[key];
  const cells: [number, number][] = [];
  for (let r = 0; r < mat.length; r++) {
    for (let c = 0; c < mat[r].length; c++) {
      if (mat[r][c]) cells.push([c, -r]);
    }
  }
  return cells;
}
