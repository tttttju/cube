import assert from 'node:assert/strict';
import { CubeModel, DEFAULT_FACE_COLORS } from '../src/core/CubeModel.ts';
import type { FaceName } from '../src/core/CubeModel.ts';
import { evaluateStages } from '../src/core/StageEvaluator.ts';
import { getNextPedagogicalHint, solveWithPedagogy } from '../src/core/HumanStepSolver.ts';
import { MultiCubeModel } from '../src/core/MultiCubeModel.ts';
import {
  evaluate2x2Stages,
  getNext2x2PedagogicalHint,
  solve2x2WithPedagogy,
} from '../src/core/Cube2x2Solver.ts';
import {
  DOJO_DRILLS_BY_ORDER,
  LESSONS_4X4,
  RESCUE_CARDS_2X2,
  RESCUE_CARDS_4X4,
} from '../src/pedagogy/MultiOrderCurricula.ts';
import { REAL_CUBE_RESCUE_PRESETS } from '../src/pedagogy/RhythmDojo.ts';
import { decodeGiikerPacket } from '../src/companion/BluetoothCubeAdapter.ts';

console.log('🧪 Running PRISM CUBE Core & Pedagogy Solver Tests...');

// 1. Group Theory Order Checks
{
  const c = new CubeModel();
  for (let i = 0; i < 6; i++) c.applyFormula("R U R' U'");
  assert.equal(c.isSolved(), true, '(R U R\' U\')^6 must equal Identity');

  for (let i = 0; i < 6; i++) c.applyFormula("L' U' L U");
  assert.equal(c.isSolved(), true, '(L\' U\' L U)^6 must equal Identity');

  // T-Perm squared = Identity (rigorous chirality test of R, U, F)
  const tPerm = "R U R' U' R' F R2 U' R' U' R U R' F'";
  c.applyFormula(tPerm);
  assert.equal(c.isSolved(), false, 'Single T-Perm should not be solved');
  c.applyFormula(tPerm);
  assert.equal(c.isSolved(), true, 'T-Perm^2 must equal Identity');
  console.log('  ✅ Group theory move identities & WCA chirality verified');
}

// 2. 54-Sticker Facelet Export / Import & Physical Parity Validation
{
  const c = new CubeModel();
  const scram = CubeModel.generateScramble(20);
  c.applyFormula(scram);

  const facelets = c.toFacelets();
  const imported = CubeModel.fromFacelets(facelets);
  assert.equal(imported.validation.valid, true, 'Scrambled cube facelets must validate');
  assert.ok(imported.cube);

  // Corrupt a single corner twist -> must be rejected!
  const twisted = structuredClone(facelets);
  const tmp = twisted.U[8]; // UFR corner U sticker
  twisted.U[8] = twisted.F[2];
  twisted.F[2] = twisted.R[0];
  twisted.R[0] = tmp;
  const badTwist = CubeModel.fromFacelets(twisted);
  assert.equal(badTwist.validation.valid, false, 'Single twisted corner must be rejected');

  // Corrupt a single edge flip -> must be rejected!
  const flipped = structuredClone(facelets);
  const eTmp = flipped.U[7]; // UF edge
  flipped.U[7] = flipped.F[1];
  flipped.F[1] = eTmp;
  const badFlip = CubeModel.fromFacelets(flipped);
  assert.equal(badFlip.validation.valid, false, 'Single flipped edge must be rejected');

  // Non-WCA mirrored centers (R <-> L) and W/Y-adjacent centers must be rejected!
  const mirrored = new CubeModel().toFacelets();
  [mirrored.R, mirrored.L] = [mirrored.L, mirrored.R];
  assert.equal(CubeModel.fromFacelets(mirrored).validation.valid, false, 'Mirrored non-WCA cube must be rejected');

  const wyAdjacent = new CubeModel().toFacelets();
  [wyAdjacent.U, wyAdjacent.F] = [wyAdjacent.F, wyAdjacent.U];
  assert.equal(CubeModel.fromFacelets(wyAdjacent).validation.valid, false, 'W/Y adjacent center cube must be rejected');

  // Rotated cube normalized to default orientation must keep all 54 stickers physically valid!
  const rotCube = new CubeModel();
  rotCube.applyFormula("y R U R' U' z2 x'");
  const normFacelets = rotCube.normalizeToDefaultOrientation().toFacelets();
  for (const face of ['U', 'D', 'F', 'B', 'R', 'L'] as FaceName[]) {
    assert.equal(normFacelets[face][4], DEFAULT_FACE_COLORS[face], `Normalized center ${face} must match default`);
  }
  assert.equal(CubeModel.fromFacelets(normFacelets).validation.valid, true, 'Normalized rotated cube must validate');

  console.log('  ✅ 54-sticker real-cube serializer & group-theory parity validator verified');
}

// 3. Human Pedagogy Step Solver — 150 Random Scrambles 100% Full Solve Verification!
{
  let totalMoves = 0;
  let totalHints = 0;
  const TRIALS = 150;

  for (let t = 0; t < TRIALS; t++) {
    const c = new CubeModel();
    const scram = CubeModel.generateScramble(22);
    c.applyFormula(scram);

    // Also test intermediate Stage 1 & Stage 3 goals on first 30 trials
    if (t < 30) {
      const daisyRes = solveWithPedagogy(c, 'daisy', 20);
      assert.equal(daisyRes.solved, true, `Daisy goal failed on trial ${t}`);

      const crossRes = solveWithPedagogy(c, 'white_cross', 35);
      assert.equal(crossRes.solved, true, `White cross goal failed on trial ${t}`);

      const f1lRes = solveWithPedagogy(c, 'first_layer', 65);
      assert.equal(f1lRes.solved, true, `First layer goal failed on trial ${t}`);
      const checkC = c.clone();
      for (const h of f1lRes.hints) checkC.applyFormula(h.moves);
      assert.equal(evaluateStages(checkC).isFirstLayerSolved, true);
    }

    const fullRes = solveWithPedagogy(c, 'full_solve', 140);
    assert.equal(
      fullRes.solved,
      true,
      `Full human pedagogy solve failed on trial ${t} (scramble: ${scram.join(' ')})`
    );
    totalMoves += fullRes.totalMoves;
    totalHints += fullRes.hints.length;
  }

  console.log(
    `  ✅ 3x3 HumanStepSolver solved ${TRIALS}/${TRIALS} random scrambles (avg ${(totalHints / TRIALS).toFixed(1)} teaching prompts, ${(totalMoves / TRIALS).toFixed(1)} moves)`
  );
}

// 4. 2x2 Pocket Cube Human Pedagogy Solver — 150 Random Scrambles Verification!
{
  const TRIALS_2X2 = 150;
  let totalMoves = 0;
  for (let t = 0; t < TRIALS_2X2; t++) {
    const c2 = new MultiCubeModel(2);
    const scram = MultiCubeModel.generateScramble(2, 12);
    c2.applyFormula(scram);

    if (t < 30) {
      const f1 = solve2x2WithPedagogy(c2, 'first_layer_2x2', 40);
      assert.equal(f1.solved, true, `2x2 first layer failed on trial ${t}`);
    }

    const res = solve2x2WithPedagogy(c2, 'full_solve_2x2', 80);
    assert.equal(res.solved, true, `2x2 full solve failed on trial ${t} (${scram.join(' ')})`);
    totalMoves += res.totalMoves;
  }
  console.log(
    `  ✅ 2x2 HumanStepSolver solved ${TRIALS_2X2}/${TRIALS_2X2} random scrambles (avg ${(totalMoves / TRIALS_2X2).toFixed(1)} moves)`
  );
}

// 5. 4x4 Master Cube Reduction, Center Scheme & Parity Algebra Verification!
{
  const c4 = new MultiCubeModel(4);
  assert.equal(c4.pieces.length, 56, '4x4 surface cubie count must be 56');
  assert.equal(c4.evaluate4x4Centers().all6CentersValidWCA, true);
  assert.equal(c4.count4x4PairedEdges(), 12);

  // PLL Parity (r2 U2 r2 Uw2 r2 Uw2) swaps UF & UB paired edges while keeping all 6 centers & 12 edge pairs grouped!
  const pllParity = 'r2 U2 r2 Uw2 r2 Uw2';
  c4.applyFormula(pllParity);
  assert.equal(c4.isSolved(), false, 'Single PLL parity should swap two edges');
  assert.equal(c4.evaluate4x4Centers().all6CentersValidWCA, true, 'PLL parity must preserve all 6 4x4 centers');
  assert.equal(c4.count4x4PairedEdges(), 12, 'PLL parity must preserve all 12 paired edges');
  c4.applyFormula(pllParity);
  assert.equal(c4.isSolved(), true, 'PLL parity squared must equal Identity');

  // OLL Parity (Rw U2 x Rw U2 Rw U2 Rw' U2 Lw U2 Rw' U2 Rw U2 Rw' U2 Rw') preserves all 6 centers & all 12 edge pairs!
  const ollParity = "Rw U2 x Rw U2 Rw U2 Rw' U2 Lw U2 Rw' U2 Rw U2 Rw' U2 Rw'";
  c4.applyFormula(ollParity);
  assert.equal(c4.isSolved(), false);
  assert.equal(c4.evaluate4x4Centers().all6CentersValidWCA, true, 'OLL parity must preserve all 6 4x4 centers');
  assert.equal(c4.count4x4PairedEdges(), 12, 'OLL parity must preserve all 12 paired edges');

  // Verify every single 4x4 interactive lesson setup + fixedMoves reaches exact target milestone!
  for (const lesson of LESSONS_4X4) {
    const sim = new MultiCubeModel(4);
    lesson.setupCube(sim);
    assert.ok(lesson.fixedMoves && lesson.fixedMoves.length > 0);
    sim.applyFormula(lesson.fixedMoves);
    if (lesson.id === 'c4_s0_wy_centers') {
      assert.equal(sim.evaluate4x4Centers().whiteYellowCentersDone, true, 'c4_s0_wy_centers must solve W/Y centers');
    } else if (lesson.id === 'c4_s0_last2_centers') {
      assert.equal(sim.evaluate4x4Centers().all6CentersValidWCA, true, 'c4_s0_last2_centers must solve all 6 WCA centers');
    } else if (lesson.id.startsWith('c4_s1_')) {
      assert.equal(sim.evaluate4x4Centers().all6CentersValidWCA, true);
      assert.equal(sim.count4x4PairedEdges(), 12, `${lesson.id} must pair all 12 4x4 edges`);
    } else {
      assert.equal(sim.isSolved(), true, `${lesson.id} must solve the 4x4 cube`);
    }
  }

  console.log('  ✅ 4x4 Reduction evaluators, all 7 interactive 4x4 lessons, and OLL/PLL Parity verified');
}

// 6. Regression Tests: Inverted Twist False-Positive Guards, 2x2 Anchor Count, Rescue Presets, Dojo & Bluetooth!
{
  // 6a. 3x3 Inverted Final Twist false-positive guard (z2 + T-Perm: Yellow bottom solved, White top scrambled!)
  const bad3x3 = new CubeModel();
  bad3x3.applyFormula("z2 R U R' U' R' F R2 U' R' U' R U R' F'");
  const h3 = getNextPedagogicalHint(bad3x3, 'full_solve');
  assert.ok(h3 && h3.moves.length > 0, '3x3 z2+T-Perm must not report solved with empty moves');
  assert.equal(solveWithPedagogy(bad3x3, 'full_solve', 140).solved, true, '3x3 z2+T-Perm must fully solve');

  // True 3x3 Stage 7b mid-progress must still stay in Stage 7b and converge!
  const stage7b = new CubeModel();
  stage7b.applyFormula("z2 R U R' U' R U R' U' D R U R' U' R U R' U' R U R' U' R U R' U' D'");
  const stage7bHint = getNextPedagogicalHint(stage7b, 'full_solve');
  assert.ok(stage7bHint && stage7bHint.stageTag.includes('7b'), 'Valid Stage 7b cube must stay in Stage 7b');
  assert.equal(solveWithPedagogy(stage7b, 'full_solve', 20).solved, true);

  // 6b. 2x2 Inverted Final Twist false-positive guard + evaluate2x2Stages without DFL
  const bad2x2 = new MultiCubeModel(2);
  bad2x2.applyFormula("z2 R U R' U' R' F R2 U' R' U' R U R' F'");
  const h2 = getNext2x2PedagogicalHint(bad2x2, 'full_solve_2x2');
  assert.ok(h2 && h2.moves.length > 0, '2x2 z2+T-Perm must not report solved with empty moves');
  assert.equal(solve2x2WithPedagogy(bad2x2, 'full_solve_2x2', 80).solved, true, '2x2 z2+T-Perm must fully solve');

  const threeOfFour2x2 = new MultiCubeModel(2);
  threeOfFour2x2.applyFormula("L' U' L");
  const eval2 = evaluate2x2Stages(threeOfFour2x2);
  assert.equal(eval2.anchorReady, true, '2x2 anchor must be detected even when DFL is the unsolved corner');
  assert.equal(eval2.bottomWhiteSolvedCount, 3, '2x2 must report 3/4 solved bottom corners when only DFL is missing');

  // 6c. 3x3 Rescue Presets must all start unsolved for their goal and solve cleanly!
  for (const preset of REAL_CUBE_RESCUE_PRESETS) {
    const c = new CubeModel();
    c.applyFormula(preset.setupFormula);
    const firstHint = getNextPedagogicalHint(c, preset.goal);
    assert.ok(firstHint && firstHint.moves.length > 0, `3x3 preset ${preset.id} must not start already solved`);

    if (preset.id === 'fake_cross') {
      for (const [x, z] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) {
        assert.equal(c.getPieceAt(x, -1, z).stickers.D, 'W', 'fake_cross must have all 4 white edges on D');
      }
      assert.equal(evaluateStages(c).isWhiteCrossSolved, false, 'fake_cross must have misaligned side colors');
    }
    if (preset.id === 'yellow_dot') {
      const rep = evaluateStages(c);
      assert.equal(rep.isSecondLayerSolved, true, 'yellow_dot must preserve F2L');
      assert.equal(rep.yellowCrossCount, 0, 'yellow_dot must start with 0 yellow cross edges on U');
    }
    assert.equal(solveWithPedagogy(c, preset.goal, 80).solved, true, `3x3 preset ${preset.id} must solve cleanly`);
  }

  // 6d. 2x2 & 4x4 Rescue Cards + Dojo Beat Label Length Integrity
  for (const card of RESCUE_CARDS_2X2) {
    const c2 = new MultiCubeModel(2);
    c2.applyFormula(card.setupFormula);
    assert.equal(c2.isSolved(), false, `2x2 rescue ${card.id} must start unsolved`);
    assert.equal(solve2x2WithPedagogy(c2, 'full_solve_2x2', 80).solved, true);
  }
  for (const card of RESCUE_CARDS_4X4) {
    const c4 = new MultiCubeModel(4);
    c4.applyFormula(card.setupFormula);
    assert.equal(c4.isSolved(), false, `4x4 rescue ${card.id} must start unsolved`);
    c4.applyFormula(card.rescueMoves!);
    assert.equal(c4.isSolved(), true, `4x4 rescue ${card.id} must solve after rescueMoves`);
  }
  for (const order of [2, 3, 4] as const) {
    for (const drill of DOJO_DRILLS_BY_ORDER[order]) {
      assert.equal(
        drill.beatLabels.length,
        drill.cycleMoves.length,
        `Dojo drill ${drill.id} beatLabels length must match cycleMoves length`
      );
    }
  }

  // 6e. Bluetooth Giiker/Xiaomi packet decoding & yellow-top orientation mapping
  const makePlainPacket = (faceIdx: number, amount: number): Uint8Array => {
    const buf = new Uint8Array(20);
    buf[16] = ((faceIdx & 0xf) << 4) | (amount & 0xf);
    return buf;
  };
  assert.equal(decodeGiikerPacket(makePlainPacket(2, 1), 'yellow_top'), 'U', 'Giiker Yellow CW -> U in yellow_top');
  assert.equal(decodeGiikerPacket(makePlainPacket(2, 1), 'white_top'), 'D', 'Giiker Yellow CW -> D in white_top');
  assert.equal(decodeGiikerPacket(makePlainPacket(3, 3), 'yellow_top'), "R'", 'Giiker Orange CCW -> R\' in yellow_top');
  assert.equal(decodeGiikerPacket(makePlainPacket(4, 2), 'yellow_top'), 'D2', 'Giiker White 180 -> D2 in yellow_top');
  assert.equal(decodeGiikerPacket(makePlainPacket(5, 1), 'yellow_top'), 'L', 'Giiker Red CW -> L in yellow_top');
  assert.equal(decodeGiikerPacket(makePlainPacket(6, 1), 'yellow_top'), 'F', 'Giiker Green CW -> F in yellow_top');

  // Test encrypted (0xa7) Giiker packet roundtrip for byte 16 (face=2 Yellow, amount=3 CCW -> U')
  const encBuf = new Uint8Array(20);
  encBuf[18] = 0xa7;
  encBuf[19] = 0x25; // k1 = 2, k2 = 5
  const GIIKER_KEY_CHECK = [
    176, 81, 104, 224, 86, 137, 237, 119, 38, 26, 193, 161, 210, 126, 150, 81, 93, 13, 236, 249, 89,
    235, 88, 24, 113, 81, 214, 131, 130, 199, 2, 169, 39, 165, 171, 41,
  ];
  const targetMoveByte = (2 << 4) | 3; // Yellow CCW -> U'
  encBuf[16] = (targetMoveByte - GIIKER_KEY_CHECK[16 + 2] - GIIKER_KEY_CHECK[16 + 5] + 512) & 0xff;
  assert.equal(decodeGiikerPacket(encBuf, 'yellow_top'), "U'", 'Encrypted Giiker packet must decode to U\'');

  console.log('  ✅ Regression suite (inverted twist guards, 2x2 anchor, presets, dojo & Giiker decoder) verified');
}

console.log('🎉 All PRISM CUBE Multi-Order (2x2 / 3x3 / 4x4) unit tests passed!');
