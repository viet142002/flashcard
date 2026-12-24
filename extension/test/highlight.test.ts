// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { showNotice, startHighlight, type Highlighting } from '../src/content/highlight';

const WORDS = [{ id: 'c1', word: 'bank', lemma: 'bank', meaning: 'bờ sông' }, { id: 'c2', word: 'steady', lemma: 'steady', meaning: '<img src=x>' }];
const registry = new Map<string, Set<Range>>();
let running: Highlighting | null = null;
let tip: ShadowRoot | null = null;
const speak = vi.fn();
const onKnown = vi.fn();
const marked = () => [...(registry.get('flashcard-saved') ?? [])].map((r) => r.toString());

function start(html: string, over = {}) {
  document.body.innerHTML = html;
  running = startHighlight({ doc: document, words: WORDS, webUrl: 'https://web.test/', speak, onKnown, busy: () => false, idle: (fn) => fn(() => 50), onTip: (r) => { tip = r; }, ...over });
}
// Points the mouse at a word: happy-dom has no layout, so the lookup is stubbed.
function pointAt(sel: string, offset: number) {
  const node = document.querySelector(sel)!.firstChild!;
  (document as unknown as Record<string, unknown>).caretPositionFromPoint = () => ({ offsetNode: node, offset });
  vi.spyOn(Range.prototype, 'getClientRects').mockReturnValue([{ left: 0, top: 0, right: 50, bottom: 20 }] as never);
  document.querySelector(sel)!.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 10, clientY: 10 }));
}

beforeEach(() => {
  vi.useFakeTimers();
  registry.clear(); tip = null; speak.mockClear();
  vi.stubGlobal('CSS', { highlights: registry });
  vi.stubGlobal('Highlight', class extends Set<Range> {});
});
afterEach(() => { running?.stop(); running = null; vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); document.body.innerHTML = ''; });

describe('tô từ trên trang (FR-29)', () => {
  test('tô từ đã lưu mà không đổi HTML của trang', () => {
    const html = '<p>The banks were <b>steady</b>.</p>';
    start(html);
    expect(marked()).toEqual(['banks', 'steady']);
    expect(document.body.innerHTML).toBe(html);
  });
  test('bỏ qua mã, ô nhập, vùng soạn thảo và phần tiếng Việt', () => {
    start('<pre>bank</pre><code>bank</code><textarea>bank</textarea><script type="x">bank</script><div contenteditable="true"><p>bank</p></div><p lang="vi">bank</p><p>bank</p>');
    expect(marked()).toHaveLength(1);
  });
  test('bỏ qua bài đọc của web (FR-36): web tự gạch chân', () => {
    start('<div data-flashcard-reader><p>bank</p></div><p>bank</p>');
    expect(marked()).toHaveLength(1);
  });
  test('nội dung thêm sau được tô, nội dung gỡ đi thì thôi', async () => {
    start('<p id="a">bank</p>');
    document.body.insertAdjacentHTML('beforeend', '<p>steady</p>');
    document.querySelector('#a')!.remove();
    await vi.advanceTimersByTimeAsync(1100);
    expect(marked()).toEqual(['steady']);
  });
  test('chữ trong cùng một nút đổi thì tô lại, không trùng', async () => {
    start('<p id="a">bank</p>');
    document.querySelector('#a')!.firstChild!.nodeValue = 'a steady bank';
    await vi.advanceTimersByTimeAsync(1100);
    expect(marked().sort()).toEqual(['bank', 'steady']);
  });
  test('dừng ở 500 chỗ', () => {
    start(`<p>${'bank '.repeat(400)}</p><p>${'bank '.repeat(400)}</p>`);
    expect(marked()).toHaveLength(500);
  });
  test('dừng ngừng tô và gỡ hết', async () => {
    start('<p>bank</p>');
    running!.stop();
    expect(registry.size).toBe(0);
    document.body.insertAdjacentHTML('beforeend', '<p>bank</p>');
    await vi.advanceTimersByTimeAsync(1100);
    expect(registry.size).toBe(0);
  });
});

describe('hộp nghĩa khi rê chuột', () => {
  test('dừng chuột 300 ms trên từ thì hiện từ, nghĩa, nghe, link thẻ; Esc thì ẩn', async () => {
    start('<p id="a">The banks</p>');
    pointAt('#a', 5);
    await vi.advanceTimersByTimeAsync(250);
    expect(tip).toBeNull();
    await vi.advanceTimersByTimeAsync(100);
    expect(tip!.textContent).toContain('bank');
    expect(tip!.textContent).toContain('bờ sông');
    const links = tip!.querySelectorAll('a');
    expect(links).toHaveLength(1);
    expect(links[0]!.textContent).toBe('bank'); // the word itself opens the card
    expect(links[0]!.getAttribute('href')).toBe('https://web.test/#/cards/c1');
    expect(links[0]!.getAttribute('title')).toBe('Mở thẻ');
    const known = tip!.querySelector('[data-role=known]')!;
    expect(known.getAttribute('aria-label')).toBe('Đã thuộc');
    expect(known.querySelector('svg')).toBeTruthy();
    expect(known.textContent).toBe('');
    (tip!.querySelector('[data-role=listen]') as HTMLElement).click();
    expect(speak).toHaveBeenCalledWith('bank');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(tip!.host.isConnected).toBe(false);
  });
  test('nút Đã thuộc báo đúng từ rồi đóng hộp', async () => {
    onKnown.mockClear();
    start('<p id="a">The banks</p>');
    pointAt('#a', 5);
    await vi.advanceTimersByTimeAsync(400);
    (tip!.querySelector('[data-role=known]') as HTMLElement).click();
    expect(onKnown).toHaveBeenCalledWith(WORDS[0]);
    expect(tip!.host.isConnected).toBe(false);
  });
  test('thông báo có Hoàn tác, chạy một lần, tự mất sau 6 giây', async () => {
    const undo = vi.fn();
    let root!: ShadowRoot;
    showNotice(document, 'Đã thuộc: bank', { label: 'Hoàn tác', run: undo }, (r) => { root = r; });
    expect(root.textContent).toContain('Đã thuộc: bank');
    root.querySelector('button')!.click();
    expect(undo).toHaveBeenCalledOnce();
    expect(root.host.isConnected).toBe(false);
    showNotice(document, 'x', undefined, (r) => { root = r; });
    await vi.advanceTimersByTimeAsync(6100);
    expect(root.host.isConnected).toBe(false);
  });
  test('ngoài từ đã lưu, hoặc khi popup tra từ đang mở, thì không hiện', async () => {
    start('<p id="a">The banks</p>');
    pointAt('#a', 1);
    await vi.advanceTimersByTimeAsync(400);
    expect(tip).toBeNull();
    running!.stop();
    start('<p id="a">The banks</p>', { busy: () => true });
    pointAt('#a', 5);
    await vi.advanceTimersByTimeAsync(400);
    expect(tip).toBeNull();
  });
  test('nghĩa chứa HTML hiện nguyên chữ', async () => {
    start('<p id="a">steady</p>');
    pointAt('#a', 2);
    await vi.advanceTimersByTimeAsync(400);
    expect(tip!.querySelector('img')).toBeNull();
    expect(tip!.textContent).toContain('<img src=x>');
  });
});
