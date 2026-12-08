import type { TierAssignment, TierRow, TierItem } from "./types";

export function assignItem(
  assignment: TierAssignment,
  itemId: number,
  tierKey: string | null,
  beforeItemId?: number,
): TierAssignment {
  if (beforeItemId === itemId && assignment.get(itemId) === tierKey) {
    return assignment;
  }
  const next = new Map(assignment);
  next.delete(itemId);
  if (tierKey === null) return next;
  if (beforeItemId === undefined) {
    next.set(itemId, tierKey);
    return next;
  }
  const reordered = new Map<number, string>();
  let inserted = false;
  for (const [id, key] of next) {
    if (!inserted && id === beforeItemId && key === tierKey) {
      reordered.set(itemId, tierKey);
      inserted = true;
    }
    reordered.set(id, key);
  }
  if (!inserted) reordered.set(itemId, tierKey);
  return reordered;
}

export function dropInsertAnchor(
  tierItemIds: number[],
  hitItemId: number,
  hitsFirstHalf: boolean,
): number | undefined {
  const index = tierItemIds.indexOf(hitItemId);
  if (index < 0) return undefined;
  return hitsFirstHalf ? hitItemId : tierItemIds[index + 1];
}

export function itemsInTier(
  items: TierItem[],
  assignment: TierAssignment,
  tierKey: string,
): TierItem[] {
  const byId = new Map(items.map((item) => [item.id, item]));
  const result: TierItem[] = [];
  for (const [itemId, key] of assignment) {
    if (key !== tierKey) continue;
    const item = byId.get(itemId);
    if (item) result.push(item);
  }
  return result;
}

export function unassignedItems(
  items: TierItem[],
  assignment: TierAssignment,
): TierItem[] {
  return items.filter((item) => !assignment.has(item.id));
}

export function mergeBoardItems(
  ...sources: (readonly TierItem[] | undefined)[]
): TierItem[] {
  const byId = new Map<number, TierItem>();
  for (const source of sources) {
    for (const item of source ?? []) {
      if (!byId.has(item.id)) byId.set(item.id, item);
    }
  }
  return [...byId.values()];
}

export function pruneAssignment(
  assignment: TierAssignment,
  tiers: TierRow[],
): TierAssignment {
  const keys = new Set(tiers.map((t) => t.key));
  const next = new Map(assignment);
  for (const [itemId, key] of assignment) {
    if (!keys.has(key)) next.delete(itemId);
  }
  return next;
}

export function toSaveItems(
  assignment: TierAssignment,
  tiers: TierRow[],
): { itemId: number; tierKey: string }[] {
  const items: { itemId: number; tierKey: string }[] = [];
  for (const tier of tiers) {
    for (const [itemId, key] of assignment) {
      if (key === tier.key) items.push({ itemId, tierKey: key });
    }
  }
  return items;
}

export type BoardSnapshot = {
  title: string;
  description?: string | null;
  isPublic?: boolean;
  tiers: TierRow[];
  items: { itemId: number; tierKey: string }[];
};

export function sameBoard(a: BoardSnapshot, b: BoardSnapshot): boolean {
  if (a.title !== b.title) return false;
  if (a.description !== b.description) return false;
  if (a.isPublic !== b.isPublic) return false;
  if (a.tiers.length !== b.tiers.length) return false;
  for (let i = 0; i < a.tiers.length; i += 1) {
    const x = a.tiers[i];
    const y = b.tiers[i];
    if (!x || !y) return false;
    if (x.key !== y.key || x.label !== y.label || x.color !== y.color) {
      return false;
    }
  }
  if (a.items.length !== b.items.length) return false;
  for (let i = 0; i < a.items.length; i += 1) {
    const x = a.items[i];
    const y = b.items[i];
    if (!x || !y) return false;
    if (x.itemId !== y.itemId) return false;
    if (x.tierKey !== y.tierKey) return false;
  }
  return true;
}

export function toAssignment(
  items: { itemId: number; tierKey: string }[],
): TierAssignment {
  return new Map(items.map((i) => [i.itemId, i.tierKey]));
}

export function parseTiersJson(json: string): TierRow[] | null {
  const isTierRow = (r: unknown): r is TierRow =>
    typeof r === "object" &&
    r !== null &&
    typeof (r as TierRow).key === "string" &&
    typeof (r as TierRow).label === "string" &&
    typeof (r as TierRow).color === "string";
  try {
    const parsed: unknown = JSON.parse(json);
    if (!Array.isArray(parsed)) return null;
    if (parsed.length === 0 || !parsed.every(isTierRow)) return null;
    return parsed;
  } catch {
    return null;
  }
}
