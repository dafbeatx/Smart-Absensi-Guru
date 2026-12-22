// src/utils/swot-analytics.utils.ts
// Re-exports the deterministic SWOT IFAS/EFAS & Cartesian Quadrant calculator for client UI, AI & Print.

export {
  buildSwotAggregateStats,
  computeSwotFromFactorSeeds,
  computeSwotIfasEfasMetrics,
  normalizeSwotGroupFactors,
  resolveSwotCartesianQuadrant,
  safeFinite,
  type RawSwotFactorSeed,
} from '../../api/_shared/swot-analytics-core';
