import assert from 'node:assert/strict';
import { CubeModel } from '../src/core/CubeModel.ts';
import { evaluateStages } from '../src/core/StageEvaluator.ts';
import { solveWithPedagogy } from '../src/core/HumanStepSolver.ts';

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
    `  ✅ HumanStepSolver solved ${TRIALS}/${TRIALS} random scrambles (avg ${(totalHints / TRIALS).toFixed(1)} teaching prompts, ${(totalMoves / TRIALS).toFixed(1)} moves)`
  );
}

console.log('🎉 All PRISM CUBE unit tests passed!');
