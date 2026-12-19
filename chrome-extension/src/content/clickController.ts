
/**
 * VisualFlow - Click Controller
 * Phase 4.3.3: Clickable Element Detection and Interaction
 */

const VISUALFLOW_EXCLUSIONS = [
  '#visualflow-floating-panel',
  '[data-visualflow-root]',
  '[data-visualflow-panel]',
].join(',');

export interface ClickableElementInfo {
  tag: string;
  text: string;
  ariaLabel: string | null;
  title: string | null;
  href: string | null;
  type: string | null;
}

function isExcluded(element: Element): boolean {
  return (
    element.matches(VISUALFLOW_EXCLUSIONS) ||
    element.closest(VISUALFLOW_EXCLUSIONS) !== null
  );
}

function isVisible(element: HTMLElement): boolean {
  const style = window.getComputedStyle(element);

  return (
    style.display !== 'none' &&
    style.visibility !== 'hidden' &&
    style.pointerEvents !== 'none' &&
    element.getClientRects().length > 0
  );
}

function getClickableSelector(): string {
  return [
    'button',
    'a[href]',
    'input[type="button"]',
    'input[type="submit"]',
    '[role="button"]',
    '[onclick]',
    '[tabindex]:not([tabindex="-1"])',
  ].join(',');
}

function getAvailableClickableElements(): HTMLElement[] {
  return Array.from(
    document.querySelectorAll<HTMLElement>(getClickableSelector())
  ).filter(
    (element) =>
      !isExcluded(element) &&
      isVisible(element)
  );
}

/**
 * Find clickable elements on the current webpage.
 */
export function getClickableElements(): ClickableElementInfo[] {
  return getAvailableClickableElements().map((element) => ({
    tag: element.tagName.toLowerCase(),
    text: (
      element.innerText ||
      (element as HTMLInputElement).value ||
      ''
    ).trim(),
    ariaLabel: element.getAttribute('aria-label'),
    title: element.getAttribute('title'),
    href: element instanceof HTMLAnchorElement
      ? element.href
      : null,
    type: element.getAttribute('type'),
  }));
}

/**
 * Click a webpage element using its current index.
 */
export function clickElement(index: number): {
  success: boolean;
  message: string;
  element?: ClickableElementInfo;
} {
  const elements = getAvailableClickableElements();

  if (
    !Number.isInteger(index) ||
    index < 0 ||
    index >= elements.length
  ) {
    return {
      success: false,
      message: 'Invalid clickable element index.',
    };
  }

  const element = elements[index];

  if (
    element instanceof HTMLButtonElement ||
    element instanceof HTMLInputElement
  ) {
    if (element.disabled) {
      return {
        success: false,
        message: 'This element is disabled.',
      };
    }
  }

  if (element.getAttribute('aria-disabled') === 'true') {
    return {
      success: false,
      message: 'This element is disabled.',
    };
  }

  const info: ClickableElementInfo = {
    tag: element.tagName.toLowerCase(),
    text: (
      element.innerText ||
      (element as HTMLInputElement).value ||
      ''
    ).trim(),
    ariaLabel: element.getAttribute('aria-label'),
    title: element.getAttribute('title'),
    href: element instanceof HTMLAnchorElement
      ? element.href
      : null,
    type: element.getAttribute('type'),
  };

  element.click();

  return {
    success: true,
    message: 'Element clicked successfully.',
    element: info,
  };
}
