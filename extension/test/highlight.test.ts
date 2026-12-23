// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { startHighlight, type Highlighting } from '../src/content/highlight';

const WORDS = [{ id: 'c1', word: 'bank', lemma: 'bank', meaning: 'bờ sông' }, { id: 'c2', word: 'steady', lemma: 'steady', meaning: '<img src=x>' }];
const registry = new Map<string, Set<Range>>();
let running: Highlighting | null = null;
let tip: ShadowRoot | null = null;
const speak = vi.fn();
const marked = () => [...(registry.get('flashcard-saved') ?? [])].map((r) => r.toString());

function start(html: string, over = {}) {
  document.body.innerHTML = html;
  running = startHighlight({ doc: document, words: WORDS, webUrl: 'https://web.test/', speak, busy: () => false, idle: (fn) => fn(() => 50), onTip: (r) => { tip = r; }, ...over });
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
    expect(tip!.querySelector('a')!.getAttribute('href')).toBe('https://web.test/#/cards/c1');
    tip!.querySelector('button')!.click();
    expect(speak).toHaveBeenCalledWith('bank');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(tip!.host.isConnected).toBe(false);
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
