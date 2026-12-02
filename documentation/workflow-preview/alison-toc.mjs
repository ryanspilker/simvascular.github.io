import {initializeSearch} from './alison-search-ui.mjs?v=2f468d363678';

const initialHash = location.hash;
const search = initializeSearch(new URL('./', import.meta.url));
const menu = document.querySelector('.site-menu');
const menuToggle = menu.querySelector('summary');
const contentsPage = document.getElementById('documentation-pages');
let menuPinned = false;
function closeMenu() {
  menuPinned = false;
  menu.open = false;
}
menu.addEventListener('pointerenter', event => {
  if (event.pointerType === 'mouse') menu.open = true;
});
menu.addEventListener('pointerleave', event => {
  if (event.pointerType === 'mouse' && !menuPinned && !menu.contains(document.activeElement)) closeMenu();
});
menuToggle.addEventListener('click', event => {
  event.preventDefault();
  menuPinned = event.detail === 0 ? !menu.open : !menuPinned;
  menu.open = menuPinned;
});
menu.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || !menu.open) return;
  event.preventDefault();
  closeMenu();
  menuToggle.focus();
});
menu.addEventListener('focusout', event => {
  if (!menu.contains(event.relatedTarget) && !menuPinned) closeMenu();
});
document.addEventListener('pointerdown', event => {
  if (menu.open && !menu.contains(event.target)) closeMenu();
});
menu.querySelector('[aria-current="page"]').addEventListener('click', () => {
  closeMenu();
  contentsPage.focus({preventScroll: true});
});
const outline = document.getElementById('documentation-outline');
const disclosures = [...outline.querySelectorAll('details[data-outline-default]')];
const setAllContents = open => {
  for (const disclosure of disclosures) disclosure.open = open;
};
document.getElementById('expand-contents').addEventListener('click', () => setAllContents(true));
document.getElementById('collapse-contents').addEventListener('click', () => setAllContents(false));
document.getElementById('contents-actions').hidden = false;
const searchLinks = document.querySelector('#search');
const workflow = document.getElementById('workflow-overview');

function fragmentId(hash) {
  try {
    return decodeURIComponent(hash.slice(1));
  } catch {
    return '';
  }
}

function contentsTarget(hash) {
  const id = fragmentId(hash);
  if (!/^(?:source|toc)-[a-f0-9]{16}$/.test(id)) return null;
  const candidates = outline.querySelectorAll(`li[id="${id}"][data-contents-row]`);
  return candidates.length === 1 ? candidates[0] : null;
}

function openAncestors(target) {
  if (target?.tagName === 'DETAILS') target.open = true;
  for (let parent = target?.parentElement; parent; parent = parent.parentElement) {
    if (parent.tagName === 'DETAILS') parent.open = true;
  }
  const disclosureId = target?.dataset.outlineDisclosure;
  const disclosure = disclosureId && document.getElementById(disclosureId);
  if (disclosure) disclosure.open = true;
}

let cancelHighlight = () => {};

function highlightWhenVisible(target) {
  let timer;
  let cancelled = false;
  const observer = new IntersectionObserver(([entry]) => {
    if (cancelled || timer !== undefined || !entry?.isIntersecting || entry.intersectionRatio === 0) return;
    observer.disconnect();
    target.classList.add('contents-jump-highlight');
    timer = setTimeout(cancel, 4000);
  }, {threshold: [0, 0.01]});
  function cancel() {
    cancelled = true;
    observer.disconnect();
    clearTimeout(timer);
    target.classList.remove('contents-jump-highlight');
  }
  cancelHighlight = cancel;
  observer.observe(target);
}

document.addEventListener('click', event => {
  const button = event.target.closest?.('button[data-outline-target]');
  if (!button || event.defaultPrevented) return;

  const hash = '#' + button.dataset.outlineTarget;
  const target = contentsTarget(hash);
  if (!target) return;

  // Save the search position for Back before changing the outline or scrolling.
  search.rememberCurrent();
  saveView(button, searchLinks);
  const url = new URL(location.href);
  url.hash = hash;
  if (url.href !== location.href) {
    history.pushState({tocJump: {hash, href: button.dataset.outlineHref}}, '', url);
  }
  search.compactResults(button.closest('#search-results > li'));
  revealContents(target, button.dataset.outlineHref);
  highlightWhenVisible(target);
});

function fragmentTarget(hash) {
  const row = contentsTarget(hash);
  if (row) return row;
  const target = document.getElementById(fragmentId(hash));
  if (!target || !outline.contains(target)) return null;
  return target.hasAttribute('data-contents-alias') ? target.closest('li[data-contents-row]') : target;
}

function revealContents(target, href) {
  cancelHighlight();
  setAllContents(false);
  openAncestors(target);
  target.scrollIntoView({block: 'center', behavior: 'instant'});
  const control = target.tagName === 'DETAILS'
    ? target.querySelector(':scope > summary')
    : [...target.querySelectorAll('a')].find(link => link.href === href) || target.querySelector('a');
  control?.focus({preventScroll: true});
  return control;
}

document.addEventListener('click', event => {
  const link = event.target.closest?.('a[data-workflow-target], a[data-contents-reference]');
  if (!link || event.defaultPrevented || event.button > 0 ||
      event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const area = link.closest('#workflow-overview, #documentation-outline');
  const target = fragmentTarget(link.hash);
  if (!area || !target) return;
  event.preventDefault();
  search.rememberCurrent();
  saveView(link, area);
  if (link.href !== location.href) {
    history.pushState({tocJump: {hash: link.hash}}, '', link.href);
  }
  const control = revealContents(target);
  highlightWhenVisible(target.tagName === 'DETAILS' && control ? control : target);
});

function saveView(control, area) {
  const row = control.closest('li[data-contents-row]');
  history.replaceState({...history.state, tocView: {
    address: location.href,
    area: area.id,
    resultRegion: control.closest('#task-navigation, #search-results')?.id,
    row: row?.id,
    controlId: control.id,
    href: control.href ?? control.dataset.outlineHref,
    button: control.tagName === 'BUTTON',
    top: control.getBoundingClientRect().top,
    scroll: window.scrollY,
    width: window.innerWidth,
    open: disclosures.map(disclosure => disclosure.open),
    results: search.resultPresentation(),
  }}, '');
}

function saveDeparture(event) {
  if (event.defaultPrevented || event.button > 0 ||
      event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const link = event.target.closest?.('a');
  const area = link?.closest('#documentation-outline, #search, #workflow-overview');
  if (!area || (link.target && link.target !== '_self') ||
      link.hasAttribute('download')) return;
  const url = new URL(link.href);
  const publishedGuide = url.origin === 'https://simvascular.github.io' &&
    /^\/(?:documentation|clinical)\//.test(url.pathname);
  const linkedReference = url.href === 'https://arxiv.org/html/2607.01662v1#S2.SS3' ||
    url.href === 'https://github.com/SimVascular/svMultiPhysics/pull/563';
  if (!publishedGuide && !linkedReference) return;

  if (area === searchLinks) search.rememberCurrent();
  saveView(link, area);
}

function savedView() {
  const saved = history.state?.tocView;
  if (saved?.address !== location.href || !Number.isFinite(saved.top) ||
      !Number.isFinite(saved.scroll) || ![outline.id, searchLinks.id, workflow.id].includes(saved.area) ||
      !Array.isArray(saved.open) || saved.open.length !== disclosures.length ||
      !saved.open.every(open => typeof open === 'boolean')) return null;
  return saved;
}

function viewControl(saved) {
  const searchRegion = ['task-navigation', 'search-results'].includes(saved.resultRegion) ? saved.resultRegion : saved.area;
  const area = saved.row ? contentsTarget('#' + saved.row) : document.getElementById(searchRegion);
  if (!area) return null;
  return [...area.querySelectorAll(saved.button ? 'button[data-outline-href]' : 'a')].find(control =>
    (!saved.controlId || control.id === saved.controlId) &&
    (saved.button ? control.dataset.outlineHref : control.href) === saved.href &&
      (control.checkVisibility?.({visibilityProperty: true}) ?? Boolean(control.getClientRects().length)));
}

document.addEventListener('click', saveDeparture);
let restoreSequence = 0;
async function restoreHistory() {
  const sequence = ++restoreSequence;
  const saved = savedView();
  cancelHighlight();
  if (!saved) {
    const target = fragmentTarget(location.hash);
    const jump = history.state?.tocJump;
    if (target && jump?.hash === location.hash) {
      await search.restoreFromUrl();
      // Match the saved-view path and run after the browser's history scroll.
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      if (sequence === restoreSequence && location.hash === jump.hash) {
        revealContents(target, jump.href);
      }
      return;
    }
    openAncestors(target);
    await search.restoreFromUrl();
    return;
  }
  disclosures.forEach((disclosure, index) => {
    if (disclosure.open !== saved.open[index]) disclosure.open = saved.open[index];
  });
  await search.restoreFromUrl();
  if (sequence !== restoreSequence) return;
  search.restoreResultPresentation(saved.results);
  // Let the browser finish its own history scroll before restoring our saved view.
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  if (sequence !== restoreSequence || savedView()?.address !== saved.address) return;
  const control = viewControl(saved);
  const top = control && window.innerWidth === saved.width
    ? window.scrollY + control.getBoundingClientRect().top - saved.top
    : saved.scroll;
  window.scrollTo({left: 0, top, behavior: 'instant'});
  control?.focus({preventScroll: true});
}

addEventListener('popstate', restoreHistory);
addEventListener('hashchange', () => {
  if (!savedView()) openAncestors(fragmentTarget(location.hash));
});
addEventListener('pageshow', () => {
  if (savedView()) restoreHistory();
});

// On initial load the browser may have tried the fragment before disclosures opened.
if (initialHash && !savedView()) {
  const target = fragmentTarget(initialHash);
  openAncestors(target);
  search.ready.then(() => {
    if (location.hash !== initialHash) return;
    (target || document.getElementById(fragmentId(initialHash)))?.scrollIntoView({behavior: 'instant'});
  });
}
