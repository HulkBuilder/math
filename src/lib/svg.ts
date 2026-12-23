/** Small helpers for drawings that are made in script. */
type Attributes = Record<string, string | number>;

export function set(element: Element, attributes: Attributes): void {
  for (const [name, value] of Object.entries(attributes)) {
    element.setAttribute(name, typeof value === 'number' ? value.toFixed(2) : value);
  }
}

export function make<K extends keyof SVGElementTagNameMap>(
  tag: K,
  parent: Element,
  attributes: Attributes = {},
): SVGElementTagNameMap[K] {
  const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
  set(element, attributes);
  parent.append(element);
  return element;
}

export const show = (element: SVGElement, visible: boolean): void => {
  element.style.display = visible ? '' : 'none';
};
