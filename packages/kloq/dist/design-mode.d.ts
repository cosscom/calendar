import * as react from 'react';
import react__default, { ReactNode } from 'react';

interface DesignModeContextValue {
    enabled: boolean;
    setEnabled: (on: boolean) => void;
    toggle: () => void;
}
declare function useDesignMode(): DesignModeContextValue;
interface DesignModeProviderProps {
    children: react.ReactNode;
    /**
     * Root of the subtree design mode annotates. When given, ⌥D only fires while
     * that subtree owns the keyboard — the embeddable case, where the provider
     * sits inside someone else's page and must not bind a global chord.
     */
    scopeRef?: react.RefObject<HTMLElement | null>;
    /**
     * Force ⌥D to be a page-wide chord. Defaults to `true` when no `scopeRef` is
     * given (`<KloqDesignMode>` wrapping an arbitrary subtree has no element to
     * scope to, and being global is its point) and `false` when one is.
     */
    globalToggle?: boolean;
}
declare function DesignModeProvider({ children, scopeRef, globalToggle, }: DesignModeProviderProps): react.ReactElement;

declare function DesignModeOverlay(): react.ReactElement | null;

/** Always-visible pill, bottom-left: the invitation to press ⌥D. */
declare function DesignModeHint(): react__default.ReactElement;

/**
 * Authored annotation pins for design mode.
 *
 * The calendar marks elements with `data-craft="<pin-id>"` (and optionally
 * `data-craft-label`); the overlay finds them and renders these notes beside
 * them. Ids present here but absent from the DOM are simply skipped.
 */
interface PinNote {
    title: string;
    note: string;
}
declare const PINS: Record<string, PinNote>;
/** Stable display order → pin numbers (1-based). */
declare const PIN_ORDER: string[];

/**
 * Network-sim registration — design mode stays generic; an app that runs a
 * simulated (or real) network can register a handle here and the inspector
 * grows a "Network" section for it. Nothing renders when no sim is
 * registered.
 *
 * Stats (`inFlight`, `lastResult`) are read imperatively off the handle;
 * `subscribe` fires on any stat/config change.
 */
interface NetworkSimHandle {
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
declare function registerNetworkSim(handle: NetworkSimHandle | null): void;
declare function getNetworkSim(): NetworkSimHandle | null;
/** Fires when a sim is registered/unregistered (not on stat changes). */
declare function subscribeNetworkSim(listener: () => void): () => void;

/**
 * Standalone design mode — wrap any subtree (not just <Kloq>) to get the
 * ⌥D inspector, annotation pins (via data-craft attributes), and hover
 * measurements over your own UI.
 */
declare function KloqDesignMode({ children, hint, }: {
    children?: ReactNode;
    hint?: boolean;
}): react.JSX.Element;

export { DesignModeHint, DesignModeOverlay, DesignModeProvider, KloqDesignMode, type NetworkSimHandle, PINS, PIN_ORDER, getNetworkSim, registerNetworkSim, subscribeNetworkSim, useDesignMode };
