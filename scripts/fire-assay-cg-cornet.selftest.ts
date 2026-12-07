/**
 * Lab Stock CG weight is the check-gold cornet after assay (WOTGCAA).
 * CG sample weight (M1) = cornet + delta. Sheets saved before this rule
 * (no cg.cgBasis) are shown exactly as filled on Manak.
 * Run: npx --yes tsx scripts/fire-assay-cg-cornet.selftest.ts
 */
import { cgSampleFromCornet, DEFAULT_CG_DELTA, finenessPpt } from '../src/data/fireAssayBis.ts'
import { mapCgToViewFields } from '../src/data/fireAssayViewLayout.ts'
import type { ManakFireAssaySheet } from '../src/data/manakFireAssayBridge.ts'

function assertEq<T>(actual: T, expected: T, label: string) {
  if (actual !== expected) {
    throw new Error(`${label}: expected ${String(expected)}, got ${String(actual)}`)
  }
}

// Screenshot sheet: Lab Stock CG1 149.611, CG2 149.772 (750).
const cornet1 = 149.611
const cornet2 = 149.772
const [d1, d2] = DEFAULT_CG_DELTA
assertEq(d1, 0.05, 'default delta 1')
assertEq(d2, 0.03, 'default delta 2')
const sample1 = cgSampleFromCornet(cornet1, d1)
const sample2 = cgSampleFromCornet(cornet2, d2)
assertEq(sample1, 149.661, 'CG1 sample = cornet + delta')
assertEq(sample2, 149.802, 'CG2 sample = cornet + delta')
assertEq(cgSampleFromCornet(0, 0.05), 0, 'no cornet → no sample')
assertEq(cgSampleFromCornet(cornet1, 0), cornet1, 'zero delta → sample equals cornet')

const cg: ManakFireAssaySheet['cg'] = {
  cg1: sample1,
  cg2: sample2,
  silverCg1: 280,
  silverCg2: 279.8,
  copperCg1: 0,
  copperCg2: 0,
  leadCg1: 4,
  leadCg2: 4,
  wotgcaa1: cornet1,
  wotgcaa2: cornet2,
  delta1: d1,
  delta2: d2,
  avgDelta: 0.04,
  cgBasis: 'cornet',
}
const v1 = mapCgToViewFields(cg, 1)
const v2 = mapCgToViewFields(cg, 2)
assertEq(v1.sampleWeight, '149.661', 'View CG1 sample weight')
assertEq(v1.wotgcaa, '149.611', 'View CG1 cornet is the Lab Stock weight')
assertEq(v2.sampleWeight, '149.802', 'View CG2 sample weight')
assertEq(v2.wotgcaa, '149.772', 'View CG2 cornet is the Lab Stock weight')
assertEq(Number((sample1 - cornet1).toFixed(3)), d1, 'CG1 sample − cornet = delta')
assertEq(v1.fineness, finenessPpt(sample1, cornet1).toFixed(3), 'CG1 fineness from masses')

// Job fineness depends only on avgDelta, which is unchanged by the cornet rule.
const legacyAvg = (d1 + d2) / 2
assertEq(
  finenessPpt(199.618, 151.139, legacyAvg),
  finenessPpt(199.618, 151.139, (cg.delta1 + cg.delta2) / 2),
  'job fineness unchanged',
)

// Old sheet (no cgBasis): shown exactly as saved / filled on Manak.
const legacy = mapCgToViewFields(
  { ...cg, cg1: 149.611, wotgcaa1: 149.561, cgBasis: undefined },
  1,
)
assertEq(legacy.sampleWeight, '149.611', 'legacy CG1 sample untouched')
assertEq(legacy.wotgcaa, '149.561', 'legacy CG1 cornet untouched')

console.log('fire-assay-cg-cornet.selftest: all assertions passed')
