import {initializeSearch} from './alison-search-ui.mjs?v=d07d4aa135a0';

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
  for (const disclosure of outline.querySelectorAll('details[data-outline-default]')) disclosure.open = open;
};
document.getElementById('expand-contents').addEventListener('click', () => setAllContents(true));
document.getElementById('collapse-contents').addEventListener('click', () => setAllContents(false));
document.getElementById('contents-actions').hidden = false;
const relatedTopics = document.getElementById('topics-major-related-tools');
if (relatedTopics) disclosures.push(relatedTopics);
const searchLinks = document.querySelector('#search');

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
  if (url.href !== location.href) history.pushState({}, '', url);
  cancelHighlight();
  for (const disclosure of disclosures) {
    disclosure.open = disclosure.dataset.outlineDefault === 'open';
  }
  openAncestors(target);
  search.compactResults(button.closest('#search-results > li'));
  target.scrollIntoView({block: 'center', behavior: 'instant'});
  const links = [...target.querySelectorAll('a')];
  (links.find(link => link.href === button.dataset.outlineHref) || links[0])?.focus({preventScroll: true});
  highlightWhenVisible(target);
});

function fragmentTarget(hash) {
  const row = contentsTarget(hash);
  if (row) return row;
  const alias = document.getElementById(fragmentId(hash));
  return alias?.hasAttribute('data-contents-alias') ? alias.closest('li[data-contents-row]') : null;
}

function saveView(control, area) {
  const row = control.closest('li[data-contents-row]');
  history.replaceState({...history.state, tocView: {
    address: location.href,
    area: area.id,
    row: row?.id,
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
  const area = link?.closest('#documentation-outline, #search');
  if (!area || (link.target && link.target !== '_self') ||
      link.hasAttribute('download')) return;
  const url = new URL(link.href);
  if (url.origin !== 'https://simvascular.github.io' ||
      !/^\/(?:documentation|clinical)\//.test(url.pathname)) return;

  if (area === searchLinks) search.rememberCurrent();
  saveView(link, area);
}

function savedView() {
  const saved = history.state?.tocView;
  if (saved?.address !== location.href || !Number.isFinite(saved.top) ||
      !Number.isFinite(saved.scroll) || ![outline.id, searchLinks.id].includes(saved.area) ||
      !Array.isArray(saved.open) || saved.open.length !== disclosures.length ||
      !saved.open.every(open => typeof open === 'boolean')) return null;
  return saved;
}

function viewControl(saved) {
  const area = saved.row ? contentsTarget('#' + saved.row) : document.getElementById(saved.area);
  if (!area) return null;
  return [...area.querySelectorAll(saved.button ? 'button[data-outline-href]' : 'a')].find(control =>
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
    openAncestors(fragmentTarget(location.hash));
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
