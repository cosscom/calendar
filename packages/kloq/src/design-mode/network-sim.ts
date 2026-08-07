"use client";

/**
 * Network-sim registration — design mode stays generic; an app that runs a
 * simulated (or real) network can register a handle here and the inspector
 * grows a "Network" section for it. Nothing renders when no sim is
 * registered.
 *
 * Stats (`inFlight`, `lastResult`) are read imperatively off the handle;
 * `subscribe` fires on any stat/config change.
 */

export interface NetworkSimHandle {
  /**
   * Whether the simulation is actually doing anything. Optional so an older
   * handle still satisfies the type; when absent the sim is always on.
   *
   * This exists so a host can register its sim ONCE at mount and let design
   * mode switch it, rather than registering and unregistering — which meant
   * the Network section only appeared after you had already turned the thing
   * on somewhere else.
   */
  getEnabled?(): boolean;
  setEnabled?(on: boolean): void;
  /** round-trip latency in ms */
  getLatency(): number;
  setLatency(ms: number): void;
  /** failure probability 0..1 */
  getFailureRate(): number;
  setFailureRate(rate: number): void;
  /** requests currently in flight */
  getInFlight(): number;
  /** outcome of the most recent settled request */
  getLastResult(): "ok" | "fail" | null;
  subscribe(listener: () => void): () => void;
}

let current: NetworkSimHandle | null = null;
const registryListeners = new Set<() => void>();

export function registerNetworkSim(handle: NetworkSimHandle | null): void {
  current = handle;
  for (const l of registryListeners) l();
}

export function getNetworkSim(): NetworkSimHandle | null {
  return current;
}

/** Fires when a sim is registered/unregistered (not on stat changes). */
export function subscribeNetworkSim(listener: () => void): () => void {
  registryListeners.add(listener);
  return () => registryListeners.delete(listener);
}
