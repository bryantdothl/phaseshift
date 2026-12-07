import type { Edge, EdgeType, Entity, Observation, SourceCall } from "./types";

/**
 * In-memory evidence store for one investigation.
 * Invariants enforced here rather than trusted to callers:
 *  - observed values must reference at least one successful SourceCall
 *  - computed / inferred values must reference the observations they came from
 *  - every edge must have a non-empty basis made of known ids
 */
export class EvidenceStore {
  readonly calls = new Map<string, SourceCall>();
  readonly observations = new Map<string, Observation>();
  readonly entities = new Map<string, Entity>();
  readonly edges: Edge[] = [];
  private seq = 0;

  nextId(prefix: string): string {
    this.seq += 1;
    return `${prefix}${String(this.seq).padStart(3, "0")}`;
  }

  addCall(call: SourceCall): void {
    this.calls.set(call.id, call);
  }

  addEntity(entity: Entity): void {
    if (!this.entities.has(entity.id)) this.entities.set(entity.id, entity);
  }

  addObservation(input: Omit<Observation, "id"> & { id?: string }): Observation {
    const obs: Observation = { ...input, id: input.id ?? this.nextId("O") };
    if (obs.basis === "observed") {
      if (obs.sourceCallIds.length === 0) throw new Error(`observed value ${obs.label} has no source call`);
      for (const c of obs.sourceCallIds) {
        const call = this.calls.get(c);
        if (!call || !call.ok) throw new Error(`observation ${obs.label} references unknown or failed call ${c}`);
      }
    } else {
      // A computed value may derive from other observations, directly from a source response, or both.
      for (const c of obs.sourceCallIds) {
        const call = this.calls.get(c);
        if (!call || !call.ok) throw new Error(`observation ${obs.label} references unknown or failed call ${c}`);
      }
      if (obs.derivedFrom.length === 0 && obs.sourceCallIds.length === 0 && obs.kind !== "data_gap") {
        throw new Error(`${obs.basis} value ${obs.label} has no derivation`);
      }
      for (const d of obs.derivedFrom) {
        if (!this.observations.has(d)) throw new Error(`observation ${obs.label} derives from unknown ${d}`);
      }
      if (!obs.method) throw new Error(`${obs.basis} value ${obs.label} has no method`);
    }
    this.observations.set(obs.id, obs);
    if (this.entities.has(obs.subject)) {
      this.addEdge("observation_about", obs.id, obs.subject, [obs.id]);
    }
    return obs;
  }

  private isKnown(id: string): boolean {
    return this.observations.has(id) || this.calls.has(id);
  }

  addEdge(type: EdgeType, from: string, to: string, basis: string[], note?: string): Edge | null {
    const cleaned = basis.filter((b) => this.isKnown(b));
    if (cleaned.length === 0) return null; // no traceable basis, no edge
    const dup = this.edges.find((e) => e.type === type && e.from === from && e.to === to);
    if (dup) return dup;
    const edge: Edge = { id: this.nextId("E"), type, from, to, basis: cleaned, note };
    this.edges.push(edge);
    return edge;
  }

  byKind(kind: Observation["kind"]): Observation[] {
    return [...this.observations.values()].filter((o) => o.kind === kind);
  }
}
