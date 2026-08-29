// jsdom lacks the layout/animation APIs the calendar touches on mount; stub them inertly.
if (typeof window !== "undefined") {
  class RO {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  window.ResizeObserver ??= RO as unknown as typeof ResizeObserver;
  window.IntersectionObserver ??= RO as unknown as typeof IntersectionObserver;
  window.matchMedia ??= (query: string) =>
    ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
      dispatchEvent: () => false,
    }) as MediaQueryList;
  const anim = () =>
    ({
      finished: Promise.resolve(),
      cancel() {},
      finish() {},
      pause() {},
      play() {},
      onfinish: null,
      oncancel: null,
    }) as unknown as Animation;
  Element.prototype.animate ??= anim;
  Element.prototype.getAnimations ??= () => [];
  Element.prototype.scrollTo ??= () => {};
  Element.prototype.scrollIntoView ??= () => {};
  window.scrollTo ??= () => {};
  Element.prototype.setPointerCapture ??= () => {};
  Element.prototype.releasePointerCapture ??= () => {};
  Element.prototype.hasPointerCapture ??= () => false;
  if (typeof PointerEvent === "undefined") {
    (globalThis as { PointerEvent: typeof MouseEvent }).PointerEvent = MouseEvent;
  }
}
