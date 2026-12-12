import {
  foundingOptionId,
  legislativeProvisionOption,
  policyItemForProvision,
  type PolicyItem,
} from "@lorsain/content/legislature";

export type ProvisionHistoryEntry = {
  provisionId: string;
  optionId: string;
  lawId: string;
  lawTitle?: string | null;
  enactedDate: string;
  previousOptionId?: string | null;
};

export type PendingEconomyPolicy = {
  sourceId: string;
  policyItems: PolicyItem[];
};

export function readCurrentProvisionOptions(meta: Record<string, unknown>): Record<string, string> {
  const raw = meta.currentProvisionOptions;
  if (!raw || typeof raw !== "object") return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v === "string") out[k] = v;
  }
  return out;
}

export function readProvisionHistory(
  meta: Record<string, unknown>,
): Record<string, ProvisionHistoryEntry[]> {
  const raw = meta.provisionHistory;
  if (!raw || typeof raw !== "object") return {};
  return raw as Record<string, ProvisionHistoryEntry[]>;
}

/** Resolve the operative option id for a provision from world metadata. */
export function operativeOptionId(
  meta: Record<string, unknown>,
  provisionId: string,
): string | null {
  const current = readCurrentProvisionOptions(meta)[provisionId];
  if (current) return current;
  return foundingOptionId(provisionId);
}

export function operativeOptionLabel(
  meta: Record<string, unknown>,
  provisionId: string,
): { optionId: string | null; label: string; founding: boolean; lawTitle: string | null } {
  const optionId = operativeOptionId(meta, provisionId);
  const founding = foundingOptionId(provisionId);
  const opt = optionId ? legislativeProvisionOption(provisionId, optionId) : null;
  const history = readProvisionHistory(meta)[provisionId] ?? [];
  const top = history.at(-1) ?? null;
  return {
    optionId,
    label: opt?.label ?? "Founding statutory position",
    founding: !top || optionId === founding,
    lawTitle: top?.lawTitle ?? null,
  };
}

export function applyCatalogueProvisionsToMeta(opts: {
  meta: Record<string, unknown>;
  provisions: Array<{ provisionId?: string; optionId?: string; repeal?: boolean }>;
  lawId: string;
  lawTitle: string;
  enactedDate: string;
}): {
  meta: Record<string, unknown>;
  policyItems: PolicyItem[];
} {
  const current = readCurrentProvisionOptions(opts.meta);
  const history = { ...readProvisionHistory(opts.meta) };
  const policyItems: PolicyItem[] = [];

  for (const p of opts.provisions) {
    if (!p.provisionId) continue;
    const previous = current[p.provisionId] ?? foundingOptionId(p.provisionId);
    if (p.repeal) {
      const founding = foundingOptionId(p.provisionId);
      if (founding) current[p.provisionId] = founding;
      else delete current[p.provisionId];
      const stack = [...(history[p.provisionId] ?? [])];
      stack.push({
        provisionId: p.provisionId,
        optionId: founding ?? "",
        lawId: opts.lawId,
        lawTitle: opts.lawTitle,
        enactedDate: opts.enactedDate,
        previousOptionId: previous,
      });
      history[p.provisionId] = stack;
      continue;
    }
    if (!p.optionId) continue;
    current[p.provisionId] = p.optionId;
    const stack = [...(history[p.provisionId] ?? [])];
    stack.push({
      provisionId: p.provisionId,
      optionId: p.optionId,
      lawId: opts.lawId,
      lawTitle: opts.lawTitle,
      enactedDate: opts.enactedDate,
      previousOptionId: previous,
    });
    history[p.provisionId] = stack;
    const item = policyItemForProvision(p.provisionId, p.optionId);
    if (item) policyItems.push(item);
  }

  const pending = Array.isArray(opts.meta.pendingEconomyPolicy)
    ? [...(opts.meta.pendingEconomyPolicy as PendingEconomyPolicy[])]
    : [];
  if (policyItems.length) {
    pending.push({ sourceId: `law:${opts.lawId}`, policyItems });
  }

  return {
    meta: {
      ...opts.meta,
      currentProvisionOptions: current,
      provisionHistory: history,
      pendingEconomyPolicy: pending,
    },
    policyItems,
  };
}

/** Replace matching provisionId entries; append only net-new catalogue rows. */
export function mergeProvisionsById(
  existing: Array<Record<string, unknown>>,
  delta: Array<Record<string, unknown>>,
): Array<Record<string, unknown>> {
  const out = existing.map((p) => ({ ...p }));
  for (const d of delta) {
    const provisionId = typeof d.provisionId === "string" ? d.provisionId : null;
    if (provisionId) {
      const idx = out.findIndex((p) => p.provisionId === provisionId);
      if (idx >= 0) out[idx] = { ...out[idx], ...d };
      else out.push({ ...d });
      continue;
    }
    out.push({ ...d });
  }
  return out;
}
