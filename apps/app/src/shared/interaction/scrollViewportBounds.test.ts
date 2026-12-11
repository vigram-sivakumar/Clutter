// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { scrollViewportBounds } from './scrollViewportBounds';

describe('shared usable scroll viewport', () => {
  it('subtracts only the opted-in layout inset from the client area', () => {
    const page = document.createElement('div');
    Object.defineProperties(page, {clientWidth:{value:400},clientHeight:{value:500},clientTop:{value:2},clientLeft:{value:1}});
    page.getBoundingClientRect = () => new DOMRect(10,20,410,510);
    // Test live layout style invalidation on a connected scroll port.
    // jsdom caches computed style for detached elements.
    document.body.append(page);
    try {
      page.setAttribute('data-scroll-viewport','');
      page.style.setProperty('--scroll-viewport-bottom-inset','48px');
      expect(scrollViewportBounds(page)).toEqual({left:11,right:411,top:22,bottom:474});
      page.style.setProperty('--scroll-viewport-bottom-inset','36px');
      expect(scrollViewportBounds(page).bottom).toBe(486);
      page.removeAttribute('data-scroll-viewport');
      expect(scrollViewportBounds(page).bottom).toBe(522);
    } finally {
      page.remove();
    }
  });
  it('does not return a negative usable height', () => {
    const port = document.createElement('div');
    port.setAttribute('data-scroll-viewport','');
    port.style.setProperty('--scroll-viewport-bottom-inset','96px');
    port.getBoundingClientRect = () => new DOMRect(0,20,50,40);
    expect(scrollViewportBounds(port).bottom).toBe(20);
  });
});

describe('symmetric page clearance', () => {
  it('uses both insets and ignores inherited values on unmarked nested ports', () => {
    const page=document.createElement('div'), child=document.createElement('div');
    page.append(child);page.setAttribute('data-scroll-viewport','');
    page.style.setProperty('--scroll-viewport-top-inset','48px');
    page.style.setProperty('--scroll-viewport-bottom-inset','48px');
    child.style.setProperty('--scroll-viewport-bottom-inset','48px');
    page.getBoundingClientRect=()=>new DOMRect(0,100,300,400);
    child.getBoundingClientRect=()=>new DOMRect(0,100,300,400);
    expect(scrollViewportBounds(page)).toEqual({left:0,right:300,top:148,bottom:452});
    expect(scrollViewportBounds(child)).toEqual({left:0,right:300,top:100,bottom:500});
  });
  it('caps two insets when a pane is smaller than their combined size', () => {
    const page=document.createElement('div');
    page.setAttribute('data-scroll-viewport','');
    page.style.setProperty('--scroll-viewport-top-inset','48px');
    page.style.setProperty('--scroll-viewport-bottom-inset','48px');
    page.getBoundingClientRect=()=>new DOMRect(0,100,300,60);
    expect(scrollViewportBounds(page).top).toBe(130);
    expect(scrollViewportBounds(page).bottom).toBe(130);
  });
});
