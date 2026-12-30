import assert from 'node:assert/strict';
import { CubeModel } from '../src/core/CubeModel.ts';
import { evaluateStages } from '../src/core/StageEvaluator.ts';
import { solveWithPedagogy } from '../src/core/HumanStepSolver.ts';
import { MultiCubeModel } from '../src/core/MultiCubeModel.ts';
import { solve2x2WithPedagogy } from '../src/core/Cube2x2Solver.ts';
import { LESSONS_4X4 } from '../src/pedagogy/MultiOrderCurricula.ts';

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

console.log('🎉 All PRISM CUBE Multi-Order (2x2 / 3x3 / 4x4) unit tests passed!');
