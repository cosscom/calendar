/* Runs inline before hydration: a ⌘K pressed while React is still loading is remembered and replayed
   by <EarlySearch> once the search provider mounts. A live <Kloq> that already claimed the key
   (preventDefault on `document`) is left alone. */
export const EARLY_SEARCH_SCRIPT = `(function(){var h=function(e){if(!(e.metaKey||e.ctrlKey)||e.key.toLowerCase()!=="k"||e.defaultPrevented)return;e.preventDefault();window.__kloqDocsSearch=true};addEventListener("keydown",h);window.__kloqDocsSearchArm=function(){removeEventListener("keydown",h);var p=window.__kloqDocsSearch===true;delete window.__kloqDocsSearch;delete window.__kloqDocsSearchArm;return p}})();`;
