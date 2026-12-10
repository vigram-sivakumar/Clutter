// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { isPageMarqueeBackground, marqueePaintBounds } from './marqueeSurface';
import { scrollViewportBounds } from './scrollViewportBounds';

describe('page marquee surface', () => {
  it('admits blank header control wrappers but excludes actual controls and scrollbars', () => {
    const page=document.createElement('div');
    page.innerHTML='<div class="page-header-controls"><button><span>Control</span></button><div class="gap"></div></div><div contenteditable="true">Title</div><div role="checkbox"></div><div class="page-cover__image"></div>';
    Object.defineProperties(page,{clientWidth:{value:390},clientHeight:{value:300}});
    vi.spyOn(page,'getBoundingClientRect').mockReturnValue(new DOMRect(0,0,400,300));
    const eligible=(selector:string)=>isPageMarqueeBackground(page,page.querySelector(selector)!,200,20);
    expect(eligible('.page-header-controls')).toBe(true);
    expect(eligible('.gap')).toBe(true);
    for(const selector of ['button','button span','[contenteditable]','[role="checkbox"]','.page-cover__image']) expect(eligible(selector)).toBe(false);
    expect(isPageMarqueeBackground(page,page,395,20)).toBe(false);
    expect(isPageMarqueeBackground(page,document.createElement('div'),20,20)).toBe(false);
  });
  it('clips paint to the whole document, not its scroll clearance or top bar', () => {
    const shell=document.createElement('div'),page=document.createElement('div'),root=document.createElement('div');
    shell.className='page__document';page.className='page__content';
    shell.append(page);page.append(root);
    page.setAttribute('data-scroll-viewport','');
    page.style.setProperty('--scroll-viewport-top-inset','48px');
    page.style.setProperty('--scroll-viewport-bottom-inset','48px');
    vi.spyOn(shell,'getBoundingClientRect').mockReturnValue(new DOMRect(100,10,400,490));
    vi.spyOn(page,'getBoundingClientRect').mockReturnValue(new DOMRect(100,50,400,450));
    expect(marqueePaintBounds(root,page)).toEqual({left:100,right:500,top:10,bottom:500});
    expect(scrollViewportBounds(page)).toEqual({left:100,right:500,top:98,bottom:452});
  });
});
