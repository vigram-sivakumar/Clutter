// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { scrollTableSelectionPage, tablePageBounds } from './tableDragScroll';

describe('table drag uses the shared usable viewport', () => {
  it('continues until the final row is above the fade, then stops without entering the rest of the page', () => {
    const page = document.createElement('div');
    page.setAttribute('data-scroll-viewport','');
    page.style.setProperty('--scroll-viewport-bottom-inset','48px');
    const table = document.createElement('table');
    page.append(table);
    document.body.append(page);
    Object.defineProperties(page,{clientWidth:{value:300},clientHeight:{value:400},scrollHeight:{value:1000}});
    page.getBoundingClientRect = () => new DOMRect(0,0,300,400);
    table.getBoundingClientRect = () => new DOMRect(0,0-page.scrollTop,300,400);
    try {
      expect(tablePageBounds(page)?.bottom).toBe(352);
      expect(scrollTableSelectionPage(page,table,100,380)).toBe(true);
      expect(page.scrollTop).toBe(24);
      expect(scrollTableSelectionPage(page,table,100,380)).toBe(true);
      expect(page.scrollTop).toBe(48);
      expect(scrollTableSelectionPage(page,table,100,380)).toBe(false);
      expect(table.getBoundingClientRect().bottom).toBe(352);
    } finally { page.remove(); }
  });
});

it('stops upward selection at the shared top clearance', () => {
  const page=document.createElement('div'),table=document.createElement('table');
  page.setAttribute('data-scroll-viewport','');
  page.style.setProperty('--scroll-viewport-top-inset','48px');
  page.style.setProperty('--scroll-viewport-bottom-inset','48px');
  page.append(table);document.body.append(page);
  Object.defineProperties(page,{clientWidth:{value:300},clientHeight:{value:400},scrollHeight:{value:1000}});
  page.getBoundingClientRect=()=>new DOMRect(0,0,300,400);
  page.scrollTop=200;
  table.getBoundingClientRect=()=>new DOMRect(0,200-page.scrollTop,300,400);
  try {
    expect(tablePageBounds(page)?.top).toBe(48);
    expect(scrollTableSelectionPage(page,table,100,10)).toBe(true);
    expect(scrollTableSelectionPage(page,table,100,10)).toBe(true);
    expect(scrollTableSelectionPage(page,table,100,10)).toBe(false);
    expect(table.getBoundingClientRect().top).toBe(48);
  } finally {page.remove();}
});
