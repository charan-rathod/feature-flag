import { randomUUID } from 'crypto';
import {
  CreateSegmentInput,
  FlagRepository,
  Segment,
  SegmentCondition,
} from '../types';
import { AuditEntry } from './auditStore';
import { ExposureInput, FlagStats, OutcomeInput, VariantStats } from './experimentStore';

export class MemorySegmentStore {
  private segments: Map<string, Segment> = new Map();

  async create(input: CreateSegmentInput): Promise<Segment> {
    const existing = await this.getByName(input.name);
    if (existing) {
      throw new Error(`Segment with name "${input.name}" already exists`);
    }

    const now = new Date().toISOString();
    const segment: Segment = {
      id: randomUUID(),
      name: input.name,
      conditions: input.conditions ?? [],
      createdAt: now,
      updatedAt: now,
    };
    this.segments.set(segment.id, segment);
    return segment;
  }

  async getByName(name: string): Promise<Segment | undefined> {
    for (const segment of this.segments.values()) {
      if (segment.name === name) return segment;
    }
    return undefined;
  }

  async getAll(): Promise<Segment[]> {
    return Array.from(this.segments.values());
  }

  async delete(id: string): Promise<boolean> {
    return this.segments.delete(id);
  }

  async update(
    id: string,
    changes: Partial<Pick<Segment, 'name'> & { conditions: SegmentCondition[] }>
  ): Promise<Segment> {
    const current = this.segments.get(id);
    if (!current) {
      throw new Error(`Segment with id "${id}" not found`);
    }

    const updated: Segment = {
      ...current,
      name: changes.name ?? current.name,
      conditions: changes.conditions ?? current.conditions,
      updatedAt: new Date().toISOString(),
    };
    this.segments.set(id, updated);
    return updated;
  }
}

interface ExposureRecord extends ExposureInput {
  createdAt: number;
}

interface OutcomeRecord extends OutcomeInput {
  createdAt: number;
}

export class MemoryExperimentStore {
  private exposures: ExposureRecord[] = [];
  private outcomes: OutcomeRecord[] = [];

  async logExposure(input: ExposureInput): Promise<void> {
    this.exposures.push({ ...input, createdAt: Date.now() });
  }

  async logOutcome(input: OutcomeInput): Promise<void> {
    this.outcomes.push({ ...input, createdAt: Date.now() });
  }

  async getStats(flagKey: string, eventName: string): Promise<FlagStats> {
    const matching = this.exposures.filter((e) => e.flagKey === flagKey);
    const byVariant = new Map<boolean, Set<string>>();
    const firstExposureByUser = new Map<string, { value: boolean; createdAt: number }>();

    for (const exp of matching) {
      if (!byVariant.has(exp.value)) {
        byVariant.set(exp.value, new Set());
      }
      byVariant.get(exp.value)!.add(exp.userId);

      const prev = firstExposureByUser.get(exp.userId);
      if (!prev || exp.createdAt < prev.createdAt) {
        firstExposureByUser.set(exp.userId, { value: exp.value, createdAt: exp.createdAt });
      }
    }

    const conversionsByVariant = new Map<boolean, Set<string>>();
    for (const outcome of this.outcomes) {
      if (outcome.eventName !== eventName) continue;
      for (const exp of matching) {
        if (exp.userId === outcome.userId && outcome.createdAt >= exp.createdAt) {
          if (!conversionsByVariant.has(exp.value)) {
            conversionsByVariant.set(exp.value, new Set());
          }
          conversionsByVariant.get(exp.value)!.add(outcome.userId);
        }
      }
    }

    const variants: VariantStats[] = [];
    for (const [variant, users] of byVariant.entries()) {
      const exposures = users.size;
      const conversions = conversionsByVariant.get(variant)?.size ?? 0;
      variants.push({
        variant,
        exposures,
        conversions,
        conversionRate: exposures > 0 ? conversions / exposures : 0,
      });
    }

    return { flagKey, eventName, variants };
  }
}

export class MemoryAuditStore {
  private entries: AuditEntry[] = [];

  async log(entry: {
    entityType: string;
    entityId: string;
    action: string;
    changes: Record<string, unknown>;
  }): Promise<void> {
    this.entries.unshift({
      id: randomUUID(),
      entityType: entry.entityType,
      entityId: entry.entityId,
      action: entry.action,
      changes: entry.changes,
      createdAt: new Date().toISOString(),
    });
  }

  async getByEntity(entityType: string, entityId: string): Promise<AuditEntry[]> {
    return this.entries.filter((e) => e.entityType === entityType && e.entityId === entityId);
  }

  async getAll(limit: number = 50): Promise<AuditEntry[]> {
    return this.entries.slice(0, limit);
  }
}

export async function seedMemoryDemoData(
  flagStore: FlagRepository,
  segmentStore: MemorySegmentStore,
  auditStore: MemoryAuditStore
): Promise<void> {
  if ((await flagStore.getAll()).length > 0) return;

  const betaSegment = await segmentStore.create({
    name: 'beta-testers',
    conditions: [{ attribute: 'plan', operator: 'in', value: ['pro', 'enterprise'] }],
  });
  await auditStore.log({
    entityType: 'segment',
    entityId: betaSegment.id,
    action: 'created',
    changes: { name: betaSegment.name },
  });

  const darkMode = await flagStore.create({
    key: 'dark-mode',
    description: 'Enable adaptive dark theme across the workspace',
    defaultValue: false,
  });
  await flagStore.update(darkMode.id, { enabled: true });
  await flagStore.setRollout(darkMode.id, { percentage: 100, serveValue: true });
  await auditStore.log({
    entityType: 'flag',
    entityId: darkMode.id,
    action: 'created',
    changes: { key: darkMode.key },
  });

  const smartSearch = await flagStore.create({
    key: 'ai-smart-search',
    description: 'Semantic vector search bar for Pro & Enterprise users',
    defaultValue: false,
  });
  await flagStore.update(smartSearch.id, { enabled: true });
  await flagStore.setRules(smartSearch.id, [
    {
      attribute: 'segment',
      operator: 'inSegment',
      value: 'beta-testers',
      serveValue: true,
    },
  ]);
  await flagStore.setRollout(smartSearch.id, { percentage: 25, serveValue: true });
  await auditStore.log({
    entityType: 'flag',
    entityId: smartSearch.id,
    action: 'created',
    changes: { key: smartSearch.key },
  });

  const newCheckout = await flagStore.create({
    key: 'new-checkout-flow',
    description: 'Single-page Express Checkout experiment',
    defaultValue: false,
  });
  await flagStore.setRollout(newCheckout.id, { percentage: 50, serveValue: true });
  await auditStore.log({
    entityType: 'flag',
    entityId: newCheckout.id,
    action: 'created',
    changes: { key: newCheckout.key },
  });
}
