import type { Attachment } from 'svelte/attachments';

// the caption, or else the nearest heading above the box
function title(box: HTMLElement) {
  let node: Element | null = box.querySelector('caption') ?? box;
  while (node && !node.matches('caption, summary, h1, h2, h3, h4, h5, h6')) {
    node = node.previousElementSibling ?? node.parentElement;
  }
  return node?.textContent.replace(/\s+/g, ' ').trim() ?? '';
}

/** lets keyboards scroll a box sideways, but only while there's something off to the side */
export const scrollable: Attachment<HTMLElement> = (box) => {
  const attributes = { tabindex: '0', role: 'region', 'aria-label': title(box) };
  const observer = new ResizeObserver(() => {
    const wide = box.scrollWidth > box.clientWidth;
    for (const [name, value] of Object.entries(attributes)) {
      if (wide) box.setAttribute(name, value);
      else box.removeAttribute(name);
    }
  });
  observer.observe(box);
  if (box.firstElementChild) observer.observe(box.firstElementChild);
  return () => observer.disconnect();
};
