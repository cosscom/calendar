/* Runs inline before hydration: a ⌘K pressed while React is still loading is remembered and replayed
   by <EarlySearch> once the search provider mounts. Capture phase on window, because react-dom stops
   propagation of discrete events at `document` while the root is hydrating (it replays them only
   through synthetic handlers), so a bubble listener would never see the press. */
export const EARLY_SEARCH_SCRIPT = `(function(){var h=function(e){if(!(e.metaKey||e.ctrlKey)||e.key.toLowerCase()!=="k"||e.defaultPrevented)return;e.preventDefault();window.__kloqDocsSearch=true};addEventListener("keydown",h,true);window.__kloqDocsSearchArm=function(){removeEventListener("keydown",h,true);var p=window.__kloqDocsSearch===true;delete window.__kloqDocsSearch;delete window.__kloqDocsSearchArm;return p}})();`;
