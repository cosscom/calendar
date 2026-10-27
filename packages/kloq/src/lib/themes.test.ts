// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getScheme, getTheme, resolveScheme, setScheme, setTheme, themeTransition } from "./themes";

const doc = document as unknown as {
  startViewTransition?: (update: () => void) => { finished: Promise<void>; ready?: Promise<void> };
};
const html = document.documentElement;

/** A `startViewTransition` that holds every update callback until `run()`, like the real one holds it for a frame. */
function deferTransitions() {
  const queued: (() => void)[] = [];
  doc.startViewTransition = (update) => {
    queued.push(update);
    return { finished: Promise.resolve() };
  };
  return {
    run() {
      for (const update of queued.splice(0)) update();
    },
  };
}

beforeEach(() => {
  localStorage.clear();
  html.removeAttribute("data-kloq-theme");
  html.classList.remove("dark");
});
afterEach(() => {
  delete doc.startViewTransition;
});

describe("without view transitions", () => {
  it("setTheme writes <html>, storage and the getter in one go", () => {
    setTheme("midnight");
    expect(html.getAttribute("data-kloq-theme")).toBe("midnight");
    expect(getTheme()).toBe("midnight");
    expect(localStorage.getItem("kloq-theme")).toBe("midnight");

    setTheme("coss");
    expect(html.hasAttribute("data-kloq-theme")).toBe(false);
    expect(getTheme()).toBe("coss");
    expect(localStorage.getItem("kloq-theme")).toBeNull();
  });

  it("setScheme toggles .dark and persists", () => {
    setScheme("dark");
    expect(html.classList.contains("dark")).toBe(true);
    expect(getScheme()).toBe("dark");
    setScheme("light");
    expect(html.classList.contains("dark")).toBe(false);
    expect(resolveScheme()).toBe("light");
  });
});

describe("with a view transition holding the DOM write", () => {
  it("getTheme and storage are current as soon as setTheme returns", () => {
    const transitions = deferTransitions();
    setTheme("nord");

    expect(getTheme()).toBe("nord");
    expect(localStorage.getItem("kloq-theme")).toBe("nord");
    expect(html.hasAttribute("data-kloq-theme")).toBe(false);

    transitions.run();
    expect(html.getAttribute("data-kloq-theme")).toBe("nord");
    expect(getTheme()).toBe("nord");
  });

  it("getScheme and resolveScheme are current as soon as setScheme returns", () => {
    const transitions = deferTransitions();
    setScheme("dark");

    expect(getScheme()).toBe("dark");
    expect(resolveScheme()).toBe("dark");
    expect(html.classList.contains("dark")).toBe(false);

    transitions.run();
    expect(html.classList.contains("dark")).toBe(true);
  });

  it("two sets before the frame land on the last one, whichever callback runs", () => {
    const transitions = deferTransitions();
    setTheme("nord");
    setTheme("paper");
    setScheme("dark");
    setTheme("coss");
    expect(getTheme()).toBe("coss");

    transitions.run();
    expect(html.hasAttribute("data-kloq-theme")).toBe(false);
    expect(html.classList.contains("dark")).toBe(true);
    expect(getTheme()).toBe("coss");
  });

  it("marks the swap on <html> for its duration", async () => {
    const transitions = deferTransitions();
    themeTransition(() => {});
    expect(html.hasAttribute("data-kloq-swapping")).toBe(true);
    transitions.run();
    await Promise.resolve();
    expect(html.hasAttribute("data-kloq-swapping")).toBe(false);
  });

  it("applies at once when startViewTransition throws", () => {
    doc.startViewTransition = () => {
      throw new Error("InvalidStateError");
    };
    setTheme("forest");
    expect(html.getAttribute("data-kloq-theme")).toBe("forest");
    expect(html.hasAttribute("data-kloq-swapping")).toBe(false);
  });

  it("handles a skipped transition's rejected `ready`", async () => {
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => unhandled.push(reason);
    process.on("unhandledRejection", onUnhandled);
    try {
      doc.startViewTransition = (update) => {
        update();
        // What a browser does when the next transition starts before this one's first frame.
        return {
          finished: Promise.resolve(),
          ready: Promise.reject(new DOMException("Transition was skipped", "AbortError")),
        };
      };
      setTheme("forest");
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(unhandled).toEqual([]);
      expect(html.getAttribute("data-kloq-theme")).toBe("forest");
      expect(html.hasAttribute("data-kloq-swapping")).toBe(false);
    } finally {
      process.off("unhandledRejection", onUnhandled);
    }
  });
});
