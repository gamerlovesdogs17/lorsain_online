-- Phase 6.3: processing vs calendar timing uses world_state.metadata only
-- (processingTickIndex, nextProcessingDueAt). No schema column changes.
-- Additive / no-op migration so deploy pipelines apply a named revision.
SELECT 1;
