"use client";

/**
 * scroller — the box the time grid scrolls in. The core hands a host the
 * element that scrolls and what goes inside it; the default renders that
 * element as it is, with the browser's own scrollbar.
 */

import { cloneElement } from "react";
import type React from "react";

export interface ScrollerProps {
  /**
   * The element that scrolls, without its children. A scroller must render exactly this element
   * as the one that scrolls: it carries `data-cal-scroll`, and the engine scrolls, measures and
   * listens through its ref.
   */
  render: React.ReactElement;
  children?: React.ReactNode;
}

/** The default: the element as it was handed in, scrolling natively. */
export function PlainScroller({ render, children }: ScrollerProps) {
  return cloneElement(render, undefined, children);
}
