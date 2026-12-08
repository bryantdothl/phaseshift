/** Drops the oldest entries (Map keeps insertion order) until the map holds at most `max`. */
export function capMap<K, V>(map: Map<K, V>, max: number): void {
  if (map.size <= max) return;
  let extra = map.size - max;
  for (const k of map.keys()) {
    if (extra-- <= 0) break;
    map.delete(k);
  }
}
