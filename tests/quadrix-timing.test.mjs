import assert from 'node:assert/strict';
import test from 'node:test';
import { QuadrixTetrisEngine } from '../src/quadrix/tetrisEngine.ts';

function advance(game, total, frame = 120) {
  for (let elapsed = 0; elapsed < total; elapsed += frame) {
    game.tick(Math.min(frame, total - elapsed));
  }
}

function bottom(cells) {
  return Math.max(...cells.map(({ row }) => row));
}

function lockedCells(game) {
  return game.getSnapshot().grid.flat().filter(Boolean).length;
}

function oneCellAboveFloor() {
  const game = new QuadrixTetrisEngine(58);
  game.start();
  for (;;) {
    const { activeCells, ghostCells } = game.getSnapshot();
    if (bottom(ghostCells) - bottom(activeCells) === 1) return game;
    assert.ok(game.softDrop());
  }
}

test('the 500 ms lock delay starts at the gravity step that lands the piece', () => {
  for (const finalFrames of [[40], [39, 1], [10, 10, 10, 10]]) {
    const game = oneCellAboveFloor();
    advance(game, 760);
    for (const delta of finalFrames) game.tick(delta);
    const { activeCells, ghostCells } = game.getSnapshot();
    assert.deepEqual(activeCells, ghostCells);

    advance(game, 499, 20);
    assert.equal(lockedCells(game), 0);
    game.tick(1);
    assert.equal(lockedCells(game), 4);
  }
});

test('pause preserves the remaining lock delay', () => {
  const game = oneCellAboveFloor();
  advance(game, 800);
  advance(game, 497);
  game.pause();
  advance(game, 1_000);
  assert.equal(lockedCells(game), 0);
  game.start();
  game.tick(2);
  assert.equal(lockedCells(game), 0);
  game.tick(1);
  assert.equal(lockedCells(game), 4);
});

function startLineFlash() {
  const game = new QuadrixTetrisEngine(20261215);
  game.start();
  const placements = [
    { hold: true, shift: -3 },
    { hold: false, shift: 0 },
    { hold: true, shift: 4 },
  ];
  for (const { hold, shift } of placements) {
    if (hold) assert.ok(game.hold());
    for (let moves = 0; moves < Math.abs(shift); moves++) assert.ok(game.move(Math.sign(shift)));
    assert.ok(game.hardDrop());
  }
  assert.deepEqual(game.getSnapshot().clearingRows, [19]);
  return game;
}

test('the next piece receives leftover frame time after the line flash', () => {
  for (const flashFrames of [[120, 100], [120, 60, 40]]) {
    const game = startLineFlash();
    for (const delta of flashFrames) game.tick(delta);
    assert.equal(game.getSnapshot().lines, 1);
    const spawn = bottom(game.getSnapshot().activeCells);
    advance(game, 759);
    assert.equal(bottom(game.getSnapshot().activeCells), spawn);
    game.tick(1);
    assert.equal(bottom(game.getSnapshot().activeCells), spawn + 1);
  }
});
