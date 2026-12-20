
/**
 * VisualFlow - Scroll Controller
 * Phase 4.3.2: Webpage Scrolling
 */

const VISUALFLOW_SCROLL_EXCLUSIONS = [
  '#visualflow-floating-panel',
  '[data-visualflow-root]',
  '[data-visualflow-panel]',
].join(',');

export type ScrollDirection = 'up' | 'down';

export interface ScrollOptions {
  direction: ScrollDirection;
  amount?: number;
  smooth?: boolean;
}

/**
 * Check whether an element belongs to VisualFlow.
 */
function isExcludedElement(element: Element): boolean {
  return (
    element.matches(VISUALFLOW_SCROLL_EXCLUSIONS) ||
    element.closest(VISUALFLOW_SCROLL_EXCLUSIONS) !== null
  );
}

/**
 * Find scrollable elements on the webpage.
 */
export function getScrollableElements(horizontal = false): Element[] {
  return Array.from(document.querySelectorAll('body *')).filter((element) => {
    if (isExcludedElement(element)) return false;

    const style = window.getComputedStyle(element);
    return ['auto', 'scroll', 'overlay'].includes(horizontal ? style.overflowX : style.overflowY) &&
      (horizontal ? element.scrollWidth > element.clientWidth : element.scrollHeight > element.clientHeight);
  });
}

/**
 * Scroll the main webpage (and YouTube/SPA primary scroll container if window is locked) up or down.
 */
export function scrollPage(options: ScrollOptions): void {
  const amount = options.amount ?? Math.round(window.innerHeight * 0.7);
  const distance = options.direction === 'down' ? amount : -amount;
  const behavior: ScrollBehavior = options.smooth === false ? 'instant' : 'smooth';

  const docScroller =
    document.scrollingElement || document.documentElement || document.body;
  const canScrollDocument =
    docScroller.scrollHeight > docScroller.clientHeight + 4;

  window.scrollBy({
    top: distance,
    behavior,
  });

  if (!canScrollDocument) {
    const candidates = getScrollableElements()
      .filter((el) => el.clientHeight >= window.innerHeight * 0.45)
      .sort(
        (a, b) =>
          b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight
      );

    if (candidates[0]) {
      candidates[0].scrollBy({
        top: distance,
        behavior,
      });
    }
  }
}

/**
 * Scroll the webpage back to the top.
 */
export function scrollToTop(smooth = true): void {
  window.scrollTo({
    top: 0,
    behavior: smooth ? 'smooth' : 'instant',
  });
}

/**
 * Scroll the webpage to the bottom.
 */
export function scrollToBottom(smooth = true): void {
  window.scrollTo({
    top: document.documentElement.scrollHeight,
    behavior: smooth ? 'smooth' : 'instant',
  });
}
