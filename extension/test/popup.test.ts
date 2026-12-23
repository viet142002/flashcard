// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { openPopup, placePopup } from '../src/content/popup';
import type { AiResult, Deck, LookupResult, Reply, SyncItem } from '../src/types';

const CARD_ID = '00000000-0000-4000-8000-000000000101';
const DECKS: Deck[] = [{ id: 'd-chung', name: 'Chung', is_default: 1 }, { id: 'd-news', name: 'Đọc báo', is_default: 0 }];
const lookup = (over: Partial<LookupResult> = {}): Reply<LookupResult> => ({ ok: true, data: {
  lemma: 'bank', found: true, ipa: '/bæŋk/', ai: null,
  entries: [{ pos: 'noun', ipa: '/bæŋk/', meanings: ['Bờ sông.', 'Ngân hàng.', 'Dãy, hàng.'], examples: ['The river burst its banks.'] }], ...over } });
const ai = (over: Partial<AiResult> = {}): Reply<AiResult & { remaining: number }> =>
  ({ ok: true, data: { index: 0, meaning_vi: 'bờ sông', note: '', model: 'gemma-4', remaining: 40, ...over } });

let root!: ShadowRoot;
let host: HTMLElement;
let opened: ReturnType<typeof openPopup>[] = [];
let saves: SyncItem[][];
let saveReply: Reply<unknown>;
const spies = { speak: vi.fn(), onSignIn: vi.fn(), onRetry: vi.fn(), onClose: vi.fn() };

const q = (sel: string) => root.querySelector(sel) as HTMLElement;
const qa = (sel: string) => [...root.querySelectorAll(sel)] as HTMLElement[];
const tick = () => new Promise((r) => setTimeout(r, 0));
const click = (sel: string) => { q(sel).dispatchEvent(new MouseEvent('click', { bubbles: true })); };
const type = (el: HTMLElement, value: string) => { (el as HTMLInputElement).value = value; el.dispatchEvent(new Event('input', { bubbles: true })); };
const checked = () => qa('[data-role=meaning]').map((r) => (r.querySelector('input[type=checkbox]') as HTMLInputElement).checked);
const rowTexts = () => qa('[data-role=meaning]').map((r) => r.querySelector('[data-role=text]')?.textContent);

function setup(over: Partial<Parameters<typeof openPopup>[0]> = {}) {
  host = document.createElement('div');
  document.body.append(host);
  const real = host.attachShadow.bind(host);
  host.attachShadow = ((init: ShadowRootInit) => (root = real(init))) as typeof host.attachShadow;
  const popup = openPopup({
    host, anchor: { left: 100, top: 100, right: 130, bottom: 120 }, word: 'bank', sentence: 'We sat on the bank of the river.',
    url: 'https://a.test/x', ...spies, newId: () => CARD_ID, now: () => 1000,
    onSave: async (c) => { saves.push(c); return saveReply; }, ...over });
  opened.push(popup);
  return popup;
}
const ready = (p: ReturnType<typeof setup>, l = lookup()) => { p.setSession({ signedIn: true, decks: DECKS, defaultDeckId: null }); p.setLookup(l); };

beforeEach(() => { saves = []; saveReply = { ok: true, data: {} }; Object.values(spies).forEach((s) => s.mockClear()); });
afterEach(() => { opened.forEach((p) => p.close()); opened = []; document.body.innerHTML = ''; });

describe('hiển thị', () => {
  test('khung chờ xuất hiện ngay, trước mọi phản hồi', () => {
    setup();
    expect(q('[data-role=status]').textContent).toContain('Đang tra');
    expect(root.textContent).toContain('bank');
  });
  test('từ, phiên âm, từ loại tiếng Việt, câu tô từ, nghĩa, ví dụ, bộ, tag, nút Lưu', () => {
    const p = setup();
    ready(p);
    expect(root.textContent).toContain('/bæŋk/');
    expect(root.textContent).toContain('danh từ');
    expect(q('mark').textContent).toBe('bank');
    expect(rowTexts()).toEqual(['Bờ sông.', 'Ngân hàng.', 'Dãy, hàng.']);
    expect(checked()).toEqual([true, false, false]);
    expect(root.textContent).toContain('The river burst its banks.');
    expect(qa('[data-role=deck] option').map((o) => o.textContent)).toEqual(['Chung', 'Đọc báo']);
    expect(q('[data-role=tag]')).toBeTruthy();
    expect((q('[data-role=save]') as HTMLButtonElement).disabled).toBe(false);
  });
  test('🔊 đọc từ', () => {
    const p = setup(); ready(p);
    click('[data-role=speak]');
    expect(spies.speak).toHaveBeenCalledWith('bank');
  });
  test('rộng 360 px, cao tối đa 480 px', () => {
    setup();
    expect(q('[data-role=box]').getAttribute('style') ?? '').toMatch(/width:\s*360px/);
    expect(root.querySelector('style')!.textContent).toMatch(/max-height:\s*480px/);
  });
});

describe('nghĩa AI đến sau', () => {
  test('chưa chạm vào danh sách: nghĩa AI lên đầu, có nhãn, được tích; nghĩa từ điển cùng chỉ số bị thay', () => {
    const p = setup(); ready(p);
    expect(q('[data-role=status]').textContent).toContain('AI đang chọn nghĩa');
    p.setAi(ai());
    expect(rowTexts()).toEqual(['bờ sông', 'Ngân hàng.', 'Dãy, hàng.']);
    expect(qa('[data-role=meaning]')[0].textContent).toContain('AI');
    expect(checked()).toEqual([true, false, false]);
    expect(root.textContent).not.toContain('gemma-4'); // no source line in the popup
    expect(root.textContent).not.toContain('Nguồn');
    expect(q('[data-role=status]').textContent).not.toContain('đang chọn');
  });
  test('đã chạm vào danh sách: lựa chọn của người dùng giữ nguyên, nghĩa AI hiện thêm không tích', () => {
    const p = setup(); ready(p);
    (qa('[data-role=meaning] input[type=checkbox]')[0] as HTMLInputElement).click();
    (qa('[data-role=meaning] input[type=checkbox]')[2] as HTMLInputElement).click();
    p.setAi(ai());
    expect(rowTexts()).toEqual(['bờ sông', 'Bờ sông.', 'Ngân hàng.', 'Dãy, hàng.']);
    expect(checked()).toEqual([false, false, false, true]);
  });
  test('đã gõ nghĩa riêng: nghĩa gõ vẫn còn và vẫn được tích', () => {
    const p = setup(); ready(p);
    click('[data-role=add]');
    type(q('[data-role=edit-input]'), 'bờ của tôi');
    (q('[data-role=edit-input]') as HTMLInputElement).blur(); // user moved on; typing in it is covered by the focus test below
    p.setAi(ai());
    expect(rowTexts().at(-1)).toBe('bờ của tôi');
    expect(checked().at(-1)).toBe(true);
    expect(checked()[0]).toBe(false);
  });
  test('AI trả -1: thêm nghĩa AI lên đầu, giữ nguyên nghĩa từ điển', () => {
    const p = setup(); ready(p);
    p.setAi(ai({ index: -1, meaning_vi: 'nghĩa riêng' }));
    expect(rowTexts()).toEqual(['nghĩa riêng', 'Bờ sông.', 'Ngân hàng.', 'Dãy, hàng.']);
    expect(checked()[0]).toBe(true);
  });
  test('kết quả AI đã cache đi kèm lookup được áp dụng ngay', () => {
    const p = setup();
    ready(p, lookup({ ai: { index: 1, meaning_vi: 'ngân hàng', note: '', model: 'gemma-4' } }));
    expect(rowTexts()[0]).toBe('ngân hàng');
    expect(root.textContent).not.toContain('đang chọn');
  });
});

describe('trạng thái', () => {
  test('hết lượt AI: vẫn lưu được', () => {
    const p = setup(); ready(p);
    p.setAi({ ok: false, error: 'limit' });
    expect(q('[data-role=status]').textContent).toContain('Hết lượt AI hôm nay');
    expect((q('[data-role=save]') as HTMLButtonElement).disabled).toBe(false);
  });
  test('không tìm thấy: ô tự gõ mở sẵn; Lưu khoá đến khi có chữ', () => {
    const p = setup(); ready(p, lookup({ found: false, entries: [], ipa: '' }));
    expect(q('[data-role=edit-input]')).toBeTruthy();
    expect((q('[data-role=save]') as HTMLButtonElement).disabled).toBe(true);
    type(q('[data-role=edit-input]'), 'ngân hàng');
    expect((q('[data-role=save]') as HTMLButtonElement).disabled).toBe(false);
  });
  test('chưa đăng nhập: nút đăng nhập Google', () => {
    const p = setup();
    p.setLookup({ ok: false, error: 'auth' });
    click('[data-role=signin]');
    expect(spies.onSignIn).toHaveBeenCalledOnce();
  });
  test('mất mạng: báo lỗi, nút thử lại gọi onRetry và quay về trạng thái chờ', () => {
    const p = setup();
    p.setLookup({ ok: false, error: 'offline' });
    expect(q('[data-role=status]').textContent).toContain('Mất mạng');
    click('[data-role=retry]');
    expect(spies.onRetry).toHaveBeenCalledOnce();
    expect(q('[data-role=status]').textContent).toContain('Đang tra');
  });
});

describe('lưu', () => {
  test('bản dịch câu của AI được lưu vào thẻ', async () => {
    const p = setup(); ready(p);
    p.setAi({ ok: true, data: { index: 0, meaning_vi: 'bờ', note: '', sentence_vi: 'Chúng tôi ngồi bên bờ sông.', example_vi: '', model: 'm', remaining: 1 } });
    click('[data-role=save]');
    await tick();
    expect(saves[0][0].row).toMatchObject({ sentence_vi: 'Chúng tôi ngồi bên bờ sông.' });
  });
  test('gửi đúng thẻ và review_state; bấm hai lần chỉ gọi một lần', async () => {
    const p = setup(); ready(p);
    click('[data-role=save]'); click('[data-role=save]');
    await tick();
    expect(saves).toHaveLength(1);
    const [card, state] = saves[0] as unknown as [{ row: Record<string, unknown> }, { row: Record<string, unknown> }];
    expect(card.row).toMatchObject({ id: CARD_ID, deck_id: 'd-chung', word: 'bank', lemma: 'bank', meaning_vi: '["Bờ sông."]', meaning_source: 'dict',
      source_sentence: 'We sat on the bank of the river.', source_url: 'https://a.test/x', example: 'The river burst its banks.', updated_at: 1000 });
    expect(state.row).toMatchObject({ card_id: CARD_ID, due_at: 1000 });
    expect(q('[data-role=save-status]').textContent).toContain('Đã lưu vào Chung');
  });
  test('lưu vào bộ và tag đã chọn; nghĩa tích thêm được lưu theo thứ tự', async () => {
    const p = setup(); ready(p);
    (q('[data-role=deck]') as HTMLSelectElement).value = 'd-news';
    q('[data-role=deck]').dispatchEvent(new Event('change', { bubbles: true }));
    type(q('[data-role=tag]'), 'news');
    (qa('[data-role=meaning] input[type=checkbox]')[1] as HTMLInputElement).click();
    click('[data-role=save]');
    await tick();
    expect((saves[0][0].row)).toMatchObject({ deck_id: 'd-news', tags: 'news', meaning_vi: '["Bờ sông.","Ngân hàng."]' });
  });
  test('nghĩa sửa hoặc tự gõ: nguồn manual, nghĩa rỗng bị bỏ', async () => {
    const p = setup(); ready(p);
    click('[data-role=edit]');
    type(q('[data-role=edit-input]'), 'bờ');
    click('[data-role=add]');
    type(q('[data-role=edit-input]'), '   ');
    click('[data-role=save]');
    await tick();
    expect(saves[0][0].row).toMatchObject({ meaning_vi: '["bờ"]', meaning_source: 'manual' });
  });
  test('Hoàn tác đẩy lại thẻ đã xoá mềm', async () => {
    const p = setup({ now: () => 1000 }); ready(p);
    click('[data-role=save]');
    await tick();
    click('[data-role=undo]');
    await tick();
    expect(saves).toHaveLength(2);
    expect(saves[1][0].row).toMatchObject({ id: CARD_ID, deleted_at: 1001 });
  });
  test('lưu lỗi mạng: giữ lựa chọn, cho thử lại với cùng id thẻ', async () => {
    const p = setup(); ready(p);
    (qa('[data-role=meaning] input[type=checkbox]')[1] as HTMLInputElement).click();
    saveReply = { ok: false, error: 'offline' };
    click('[data-role=save]');
    await tick();
    expect(q('[data-role=save-status]').textContent).toContain('Mất mạng');
    expect(checked()).toEqual([true, true, false]);
    saveReply = { ok: true, data: {} };
    click('[data-role=save]');
    await tick();
    expect(saves).toHaveLength(2);
    expect((saves[1][0].row as { id: string }).id).toBe(saves[0][0].row.id);
    expect(q('[data-role=save-status]').textContent).toContain('Đã lưu');
  });
  test('Lưu khoá khi không nghĩa nào được tích', () => {
    const p = setup(); ready(p);
    (qa('[data-role=meaning] input[type=checkbox]')[0] as HTMLInputElement).click();
    expect((q('[data-role=save]') as HTMLButtonElement).disabled).toBe(true);
  });
  test('hết phiên khi lưu (auth): hiện nút đăng nhập, không mất lựa chọn', async () => {
    const p = setup(); ready(p);
    saveReply = { ok: false, error: 'auth' };
    click('[data-role=save]');
    await tick();
    expect(q('[data-role=signin]')).toBeTruthy();
    expect(checked()[0]).toBe(true);
  });
});

describe('bàn phím, đóng, an toàn', () => {
  const key = (k: string, target: EventTarget = q('[data-role=box]')) => target.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, composed: true, cancelable: true }));
  test('Enter trong popup lưu một lần dù bấm thêm nút', async () => {
    const p = setup(); ready(p);
    key('Enter'); click('[data-role=save]');
    await tick();
    expect(saves).toHaveLength(1);
  });
  test('Enter gõ ở chỗ khác của trang không lưu và không bị chặn', async () => {
    const p = setup(); ready(p);
    const page = document.createElement('input');
    document.body.append(page);
    const ev = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    page.dispatchEvent(ev);
    await tick();
    expect(saves).toHaveLength(0);
    expect(ev.defaultPrevented).toBe(false);
  });
  test('popup nhận tiêu điểm khi mở và giữ tiêu điểm sau mỗi lần vẽ lại', () => {
    const p = setup();
    expect(root.activeElement?.getAttribute('data-role')).toBe('box');
    ready(p);
    p.setAi(ai());
    expect(root.activeElement?.getAttribute('data-role')).toBe('box');
  });
  test('Esc đóng và gỡ host, bất kể tiêu điểm ở đâu', () => {
    setup();
    key('Escape', document.body);
    expect(spies.onClose).toHaveBeenCalledOnce();
    expect(host.isConnected).toBe(false);
  });
  test('bấm ngoài popup đóng; bấm trong popup không đóng', () => {
    const p = setup(); ready(p);
    q('[data-role=box]').dispatchEvent(new MouseEvent('mousedown', { bubbles: true, composed: true }));
    expect(spies.onClose).not.toHaveBeenCalled();
    document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    expect(spies.onClose).toHaveBeenCalledOnce();
  });
  test('đã đóng thì phản hồi muộn không làm gì và không ném lỗi', () => {
    const p = setup();
    p.close();
    expect(() => { p.setLookup(lookup()); p.setAi(ai()); p.setSession({ signedIn: true, decks: DECKS, defaultDeckId: null }); }).not.toThrow();
  });
  test('chữ độc hiện nguyên chữ, không tạo img hay script', () => {
    const evil = '<img src=x onerror=alert(1)>';
    const p = setup({ word: evil, sentence: `${evil} <script>alert(1)</script>` });
    ready(p, lookup({ entries: [{ pos: 'noun', ipa: evil, meanings: [evil, '<script>alert(2)</script>'], examples: [evil] }] }));
    p.setAi(ai({ meaning_vi: evil, model: evil }));
    expect(root.querySelector('img')).toBeNull();
    expect(root.querySelector('script')).toBeNull();
    expect(root.textContent).toContain(evil);
    expect(root.textContent).toContain('<script>alert(2)</script>');
  });
});

describe('vị trí', () => {
  test('placePopup: dưới vùng chọn khi đủ chỗ, lật lên khi sát đáy, kẹp trong màn hình', () => {
    const view = { width: 1024, height: 768 };
    expect(placePopup({ left: 100, top: 100, right: 130, bottom: 120 }, view)).toEqual({ left: 100, top: 128, maxHeight: 480 });
    expect(placePopup({ left: 100, top: 700, right: 130, bottom: 720 }, view)).toEqual({ left: 100, bottom: 76, maxHeight: 480 });
    expect(placePopup({ left: 1000, top: 100, right: 1020, bottom: 120 }, view).left).toBe(1024 - 360 - 8);
    expect(placePopup({ left: -50, top: 100, right: -20, bottom: 120 }, view).left).toBe(8);
  });
  test('chỗ trống ít hơn 480 px: chiều cao bị giới hạn đúng bằng chỗ trống, AI về cũng không tràn màn hình', () => {
    const view = { width: 1024, height: 600 };
    expect(placePopup({ left: 100, top: 200, right: 130, bottom: 220 }, view)).toEqual({ left: 100, top: 228, maxHeight: 364 });
    expect(placePopup({ left: 100, top: 360, right: 130, bottom: 380 }, view)).toEqual({ left: 100, bottom: 248, maxHeight: 344 });
  });
  test('hai phía đều chật: dán vào mép màn hình, vẫn nằm trọn trong khung nhìn', () => {
    const view = { width: 1024, height: 400 };
    expect(placePopup({ left: 100, top: 210, right: 130, bottom: 230 }, view)).toEqual({ left: 100, top: 8, maxHeight: 260 });
    expect(placePopup({ left: 100, top: 160, right: 130, bottom: 180 }, view)).toEqual({ left: 100, bottom: 8, maxHeight: 260 });
  });
  test('vùng chọn đã cuộn khỏi màn hình: popup vẫn ở trong khung nhìn', () => {
    const view = { width: 1024, height: 768 };
    expect(placePopup({ left: 100, top: -300, right: 130, bottom: -280 }, view).top).toBe(8);
  });
  test('popup giới hạn chiều cao theo chỗ trống', () => {
    setup({ anchor: { left: 100, top: 400, right: 130, bottom: 420 } });
    expect(q('[data-role=box]').style.maxHeight).toBe(`${Math.min(480, 400 - 16)}px`);
  });
  test('popup áp dụng vị trí lên host', () => {
    setup({ anchor: { left: 1000, top: 700, right: 1020, bottom: 720 } });
    expect(parseFloat(host.style.left)).toBeLessThanOrEqual(1024 - 360);
    expect(host.style.bottom).not.toBe('');
  });
});

describe('sửa sau review', () => {
  const key = (k: string, target: EventTarget) => target.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, composed: true, cancelable: true }));

  test('đăng nhập lại sau khi lưu bị 401: giữ nguyên lựa chọn, hết báo cần đăng nhập, lưu lại được cùng id thẻ', async () => {
    const p = setup(); ready(p);
    (qa('[data-role=meaning] input[type=checkbox]')[1] as HTMLInputElement).click();
    click('[data-role=add]');
    type(q('[data-role=edit-input]'), 'nghĩa riêng');
    saveReply = { ok: false, error: 'auth' };
    click('[data-role=save]');
    await tick();
    expect(q('[data-role=signin]')).toBeTruthy();
    const before = checked();
    p.setSession({ signedIn: true, decks: DECKS, defaultDeckId: null });
    p.setLookup(lookup());
    expect(checked()).toEqual(before);
    expect(rowTexts()).toContain('nghĩa riêng');
    expect(q('[data-role=signin]')).toBeNull();
    saveReply = { ok: true, data: {} };
    click('[data-role=save]');
    await tick();
    expect(saves).toHaveLength(2);
    expect((saves[1][0].row as { id: string }).id).toBe(saves[0][0].row.id);
    expect((saves[1][0].row as { meaning_vi: string }).meaning_vi).toBe('["Bờ sông.","Ngân hàng.","nghĩa riêng"]');
  });

  test('AI đến khi đang lưu: không đổi lựa chọn; hàng bị khoá khi không còn sửa được', async () => {
    let finish!: (r: Reply<unknown>) => void;
    const p = setup({ onSave: (c) => { saves.push(c); return new Promise((r) => { finish = r; }); } });
    ready(p);
    click('[data-role=save]');
    p.setAi(ai());
    expect(checked()).toEqual([true, false, false]);
    expect(qa('[data-role=meaning] input[type=checkbox]').every((c) => (c as HTMLInputElement).disabled)).toBe(true);
    expect((qa('[data-role=edit]')[0] as HTMLButtonElement).disabled).toBe(true);
    finish({ ok: true, data: {} });
    await tick();
    expect((saves[0][0].row as { meaning_vi: string }).meaning_vi).toBe('["Bờ sông."]');
    expect(root.textContent).toContain('Đã lưu');
    expect(qa('[data-role=meaning] input[type=checkbox]').every((c) => (c as HTMLInputElement).disabled)).toBe(true);
  });

  test('phím gõ trong popup không lọt ra trang; Esc trong popup vẫn đóng', () => {
    const p = setup(); ready(p);
    const leaked: string[] = [];
    const spy = (e: Event) => leaked.push(e.type);
    window.addEventListener('keydown', spy); window.addEventListener('keyup', spy); window.addEventListener('keypress', spy);
    for (const type of ['keydown', 'keyup', 'keypress']) q('[data-role=tag]').dispatchEvent(new KeyboardEvent(type, { key: 's', bubbles: true, composed: true }));
    expect(leaked).toEqual([]);
    key('Escape', q('[data-role=tag]'));
    expect(spies.onClose).toHaveBeenCalledOnce();
    window.removeEventListener('keydown', spy); window.removeEventListener('keyup', spy); window.removeEventListener('keypress', spy);
  });

  test('Enter trên nút trong popup không lưu và không bị chặn; Enter trên khung vẫn lưu', async () => {
    const p = setup(); ready(p);
    const ev = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true, cancelable: true });
    q('[data-role=close]').dispatchEvent(ev);
    await tick();
    expect(saves).toHaveLength(0);
    expect(ev.defaultPrevented).toBe(false);
    key('Enter', q('[data-role=tag]'));
    await tick();
    expect(saves).toHaveLength(1);
  });

  test('AI đến khi đang gõ nghĩa: ô gõ vẫn mở, giữ chữ, tiêu điểm và vị trí con trỏ', () => {
    const p = setup(); ready(p);
    click('[data-role=add]');
    const input = q('[data-role=edit-input]') as HTMLInputElement;
    type(input, 'abcdef');
    input.setSelectionRange(3, 3);
    p.setAi(ai());
    const after = q('[data-role=edit-input]') as HTMLInputElement;
    expect(after).toBeTruthy();
    expect(after.value).toBe('abcdef');
    expect(root.activeElement).toBe(after);
    expect(after.selectionStart).toBe(3);
  });
});

describe('trạng thái tải ngay tại nơi bấm', () => {
  const pendingSave = () => {
    let finish!: (r: Reply<unknown>) => void;
    const p = setup({ onSave: (c) => { saves.push(c); return new Promise((r) => { finish = r; }); } });
    ready(p);
    return { finish: (r: Reply<unknown>) => finish(r) };
  };

  test('mở popup: có vòng xoay khi đang tra và khi AI đang chọn; hết thì mất', () => {
    const p = setup();
    expect(q('[data-role=status] .spinner')).toBeTruthy();
    ready(p);
    expect(q('[data-role=status] .spinner')).toBeTruthy();
    p.setAi(ai());
    expect(q('[data-role=status] .spinner')).toBeNull();
  });
  test('chưa có danh sách bộ: ô bộ ghi đang tải', () => {
    const p = setup();
    p.setLookup(lookup());
    expect(q('[data-role=deck]').textContent).toContain('Đang tải');
    p.setSession({ signedIn: true, decks: DECKS, defaultDeckId: null });
    expect(q('[data-role=deck]').textContent).not.toContain('Đang tải');
  });
  test('bấm Lưu: chính nút đó quay và bị khoá; xong thì báo ngay tại chỗ nút', async () => {
    const s = pendingSave();
    click('[data-role=save]');
    const button = q('[data-role=save]') as HTMLButtonElement;
    expect(button.textContent).toContain('Đang lưu');
    expect(button.querySelector('.spinner')).toBeTruthy();
    expect(button.disabled).toBe(true);
    expect(button.getAttribute('aria-busy')).toBe('true');
    s.finish({ ok: true, data: {} });
    await tick();
    const footer = q('[data-role=actions]');
    expect(footer.textContent).toContain('Đã lưu vào Chung');
    expect(footer.querySelector('[data-role=undo]')).toBeTruthy();
    expect(q('[data-role=status]').textContent).toBe('');
  });
  test('lưu lỗi: thông báo nằm cạnh nút Lưu, không ở đầu popup', async () => {
    const s = pendingSave();
    click('[data-role=save]');
    s.finish({ ok: false, error: 'offline' });
    await tick();
    expect(q('[data-role=actions] [role=alert]').textContent).toContain('Mất mạng');
    expect((q('[data-role=save]') as HTMLButtonElement).disabled).toBe(false);
  });
  test('bấm Hoàn tác: nút Hoàn tác quay đến khi xong', async () => {
    const s = pendingSave();
    click('[data-role=save]');
    s.finish({ ok: true, data: {} });
    await tick();
    click('[data-role=undo]');
    const undo = q('[data-role=undo]') as HTMLButtonElement;
    expect(undo.querySelector('.spinner')).toBeTruthy();
    expect(undo.disabled).toBe(true);
    click('[data-role=undo]');
    expect(saves).toHaveLength(2);
    s.finish({ ok: true, data: {} });
    await tick();
    expect(q('[data-role=actions]').textContent).toContain('Đã hoàn tác');
  });
  test('bấm Đăng nhập: nút quay và bị khoá; huỷ đăng nhập thì bấm lại được', async () => {
    let done!: () => void;
    const onSignIn = vi.fn(() => new Promise<void>((r) => { done = r; }));
    const p = setup({ onSignIn });
    p.setLookup({ ok: false, error: 'auth' });
    click('[data-role=signin]');
    const button = () => q('[data-role=signin]') as HTMLButtonElement;
    expect(button().querySelector('.spinner')).toBeTruthy();
    expect(button().disabled).toBe(true);
    click('[data-role=signin]');
    expect(onSignIn).toHaveBeenCalledOnce();
    done();
    await tick();
    expect(button().disabled).toBe(false);
  });
});

describe('nút Lưu luôn trong tầm mắt', () => {
  test('vẽ lại không làm popup nhảy về đầu', () => {
    const p = setup(); ready(p);
    q('[data-role=body]').scrollTop = 120;
    p.setAi(ai());
    expect(q('[data-role=body]').scrollTop).toBe(120);
  });
  test('đầu và chân popup đứng yên, chỉ phần giữa cuộn', () => {
    const p = setup(); ready(p);
    expect([...q('[data-role=box]').children].map((c) => c.className)).toEqual(['head', 'body', 'foot']);
    const css = root.querySelector('style')!.textContent!;
    expect(css).toMatch(/\.body \{[^}]*min-height: 0;[^}]*overflow: auto/);
    expect(css).toMatch(/\.box \{[^}]*flex-direction: column/);
  });
  test('AI đang chọn nghĩa giữ chỗ ngay trong danh sách nên khi AI về các dòng không bị đẩy', () => {
    const p = setup(); ready(p);
    const list = () => q('.list');
    expect(list().firstElementChild!.getAttribute('data-role')).toBe('status');
    expect(q('[data-role=sentence-wait]')).toBeTruthy();
    p.setAi(ai());
    expect(list().firstElementChild!.textContent).toBe(''); // hidden by .status:empty, the AI row takes its place
    expect(q('[data-role=sentence-wait]')).toBeNull();
  });
});

describe('danh sách nghĩa gọn', () => {
  const many = (n: number) => lookup({ entries: [{ pos: 'noun', ipa: '', meanings: Array.from({ length: n }, (_, i) => `nghĩa ${i + 1}`), examples: [] }] });

  test('chỉ hiện 3 nghĩa đầu và nút Xem thêm; bấm thì hiện hết, bấm lại thì thu gọn', () => {
    const p = setup(); ready(p, many(8));
    expect(rowTexts()).toEqual(['nghĩa 1', 'nghĩa 2', 'nghĩa 3']);
    expect(q('[data-role=more]').textContent).toBe('Xem thêm 5 nghĩa');
    click('[data-role=more]');
    expect(rowTexts()).toHaveLength(8);
    click('[data-role=more]');
    expect(rowTexts()).toHaveLength(3);
  });
  test('nghĩa AI và nghĩa đã tích luôn hiện dù đang thu gọn', () => {
    const p = setup(); ready(p, many(8));
    click('[data-role=more]');
    (qa('[data-role=meaning] input[type=checkbox]')[6] as HTMLInputElement).click();
    click('[data-role=more]');
    expect(rowTexts()).toEqual(['nghĩa 1', 'nghĩa 2', 'nghĩa 3', 'nghĩa 7']);
    p.setAi(ai({ index: -1, meaning_vi: 'theo AI' }));
    expect(rowTexts()).toEqual(['theo AI', 'nghĩa 1', 'nghĩa 2', 'nghĩa 3', 'nghĩa 7']);
  });
  test('từ 3 nghĩa trở xuống thì không có nút Xem thêm', () => {
    const p = setup(); ready(p, many(3));
    expect(q('[data-role=more]')).toBeNull();
  });
  test('bấm vào chữ của nghĩa cũng tích hoặc bỏ tích; bấm ✎ thì không đổi tích', () => {
    const p = setup(); ready(p);
    (qa('[data-role=meaning] [data-role=text]')[1]).click();
    expect(checked()).toEqual([true, true, false]);
    (qa('[data-role=meaning] [data-role=text]')[1]).click();
    expect(checked()).toEqual([true, false, false]);
    (qa('[data-role=edit]')[2]).click();
    expect(checked()).toEqual([true, false, false]);
  });
});

describe('giao diện popup gọn', () => {
  test('mỗi từ loại là một nhãn riêng, không lặp', () => {
    const p = setup();
    const entry = (pos: string) => ({ pos, ipa: '', meanings: [`m-${pos}`], examples: [] });
    ready(p, lookup({ entries: [entry('noun'), entry('verb'), entry('noun'), entry('adj')] }));
    expect(qa('[data-role=pos]').map((t) => t.textContent)).toEqual(['danh từ', 'động từ', 'tính từ']);
    qa('[data-role=pos]').forEach((t) => expect(t.classList.contains('chip')).toBe(true));
  });
  test('nút nghe là icon loa, có tên cho trình đọc màn hình', () => {
    const p = setup(); ready(p);
    const speak = q('[data-role=speak]');
    expect(speak.querySelector('svg')).toBeTruthy();
    expect(speak.textContent).toBe('');
    expect(speak.getAttribute('aria-label')).toBe('Nghe phát âm');
  });
  test('bộ và tag ẩn mặc định, mở bằng nút mang tên bộ, và vẫn mở sau khi vẽ lại', () => {
    const p = setup(); ready(p);
    const panel = () => q('[data-role=details-panel]');
    const toggle = () => q('[data-role=details]');
    expect(panel().hidden).toBe(true);
    expect(toggle().getAttribute('aria-expanded')).toBe('false');
    expect(toggle().textContent).toBe('Chung');
    expect(toggle().getAttribute('aria-label')).toBe('Bộ thẻ: Chung. Đổi bộ và tag');
    click('[data-role=details]');
    expect(panel().hidden).toBe(false);
    expect(toggle().getAttribute('aria-expanded')).toBe('true');
    p.setAi(ai());
    expect(panel().hidden).toBe(false);
    const deck = q('[data-role=deck]') as HTMLSelectElement;
    expect(toggle().textContent).toBe('Ẩn chi tiết');
    deck.value = 'd-news';
    deck.dispatchEvent(new Event('change'));
    click('[data-role=details]');
    expect(panel().hidden).toBe(true);
    expect(toggle().textContent).toBe('Đọc báo');
  });
  test('không mở chi tiết vẫn lưu được vào bộ mặc định', async () => {
    const p = setup(); ready(p);
    click('[data-role=save]');
    await tick();
    expect(saves[0][0].row).toMatchObject({ deck_id: 'd-chung', tags: '' });
  });
});

test('từ dài hay nhiều nhãn cũng không đẩy nút đóng xuống dòng: nút ghim góc trên phải', () => {
  setup();
  const css = root.querySelector('style')!.textContent!;
  expect(css).toMatch(/\.head \{[^}]*position: relative;[^}]*padding-right: 48px/);
  expect(css).toMatch(/\.head \.close \{[^}]*position: absolute;[^}]*top: 8px;[^}]*right: 8px/);
  expect(q('[data-role=close]').classList.contains('close')).toBe(true);
});

describe('bản dịch câu', () => {
  const both = { sentence_vi: 'Chúng tôi ngồi bên bờ sông.', example_vi: 'Con sông tràn bờ.' };

  test('AI trả về thì hiện dịch dưới câu đang đọc và dưới câu ví dụ', () => {
    const p = setup(); ready(p);
    expect(q('[data-role=sentence-vi]')).toBeNull();
    p.setAi(ai(both));
    expect(q('[data-role=sentence-vi]').textContent).toBe(both.sentence_vi);
    expect(q('[data-role=example-vi]').textContent).toBe(both.example_vi);
  });
  test('kết quả đã cache cũng hiện dịch', () => {
    const p = setup();
    ready(p, lookup({ ai: { index: 0, meaning_vi: 'bờ', note: '', model: 'm', ...both } }));
    expect(q('[data-role=sentence-vi]').textContent).toBe(both.sentence_vi);
  });
  test('kết quả cũ không có bản dịch: không có dòng trống', () => {
    const p = setup(); ready(p);
    p.setAi(ai());
    expect(q('[data-role=sentence-vi]')).toBeNull();
    expect(q('[data-role=example-vi]')).toBeNull();
  });
  test('AI về khi đã bấm Lưu: vẫn hiện dịch, lựa chọn không đổi', () => {
    const p = setup({ onSave: () => new Promise(() => {}) }); ready(p);
    click('[data-role=save]');
    p.setAi(ai(both));
    expect(q('[data-role=sentence-vi]').textContent).toBe(both.sentence_vi);
    expect(checked()).toEqual([true, false, false]);
  });
  test('bản dịch chứa HTML hiện nguyên chữ', () => {
    const p = setup(); ready(p);
    p.setAi(ai({ sentence_vi: '<img src=x onerror=alert(1)>', example_vi: '<script>x</script>' }));
    expect(root.querySelector('img')).toBeNull();
    expect(root.querySelector('script')).toBeNull();
  });
});

describe('từ đã lưu (FR-07)', () => {
  const OLD = { id: 'old-1', deck_id: 'd-news', word: 'Banks', lemma: 'bank', meaning_vi: '["Ngân hàng."]', ipa: '/bæŋk/', example: 'e', source_sentence: 's', sentence_vi: 'v',
    source_url: 'https://a.test/old', tags: 'news', meaning_source: 'dict', updated_at: 5000 };

  test('không trùng thì không cảnh báo', () => {
    const p = setup(); ready(p);
    expect(q('[data-role=merge]')).toBeNull();
    expect(root.textContent).not.toContain('Đã có thẻ');
  });
  test('trùng: cảnh báo kèm nghĩa cũ, hai lựa chọn', () => {
    const p = setup(); ready(p, lookup({ duplicate: OLD }));
    expect(q('[data-role=duplicate]').textContent).toContain('Banks');
    expect(q('[data-role=duplicate]').textContent).toContain('Ngân hàng.');
    expect(q('[data-role=merge]').textContent).toBe('Thêm vào thẻ cũ');
    expect(q('[data-role=save]').textContent).toBe('Tạo thẻ mới');
  });
  test('Thêm vào thẻ cũ: giữ nguyên thẻ, chỉ thêm nghĩa mới, không đụng lịch ôn; Hoàn tác trả lại nghĩa cũ', async () => {
    const p = setup(); ready(p, lookup({ duplicate: OLD }));
    click('[data-role=merge]');
    await tick();
    expect(saves[0]).toEqual([{ table: 'cards', row: { ...OLD, meaning_vi: '["Ngân hàng.","Bờ sông."]', updated_at: 5001, deleted_at: null } }]);
    expect(root.textContent).toContain('Đã thêm vào thẻ cũ');
    click('[data-role=undo]');
    await tick();
    expect(saves[1]).toEqual([{ table: 'cards', row: { ...OLD, updated_at: 5002, deleted_at: null } }]);
  });
  test('Tạo thẻ mới: lưu như thường', async () => {
    const p = setup(); ready(p, lookup({ duplicate: OLD }));
    click('[data-role=save]');
    await tick();
    expect(saves[0].map((s) => s.table)).toEqual(['cards', 'review_states']);
    expect(saves[0][0].row.id).toBe(CARD_ID);
  });
  test('Enter chọn Thêm vào thẻ cũ', async () => {
    const p = setup(); ready(p, lookup({ duplicate: OLD }));
    q('[data-role=box]').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await tick();
    expect(saves[0]).toHaveLength(1);
  });
});

describe('lỗi và giới hạn', () => {
  test('máy chủ trả 429: nói hết hạn mức, không báo "Lỗi máy chủ"', async () => {
    const p = setup();
    p.setSession({ signedIn: true, decks: DECKS, defaultDeckId: null });
    p.setLookup({ ok: false, error: 'limit' });
    expect(q('[data-role=status]').textContent).toContain('hết lượt');
    expect(root.textContent).not.toContain('Lỗi máy chủ');
    p.setLookup(lookup());
    saveReply = { ok: false, error: 'limit' };
    click('[data-role=save]');
    await tick();
    expect(q('[data-role=save-status]').textContent).toContain('hết lượt');
  });
  test('Hoàn tác lỗi thì báo và cho thử lại', async () => {
    const p = setup(); ready(p);
    click('[data-role=save]'); await tick();
    saveReply = { ok: false, error: 'offline' };
    click('[data-role=undo]'); await tick();
    expect(q('[data-role=save-status]').textContent).toContain('Không hoàn tác được');
    expect(q('[data-role=undo]')).toBeTruthy();
  });
  test('ô nhập có giới hạn độ dài; nghĩa dài quá tổng 2000 ký tự thì khoá Lưu và nói lý do', () => {
    const p = setup(); ready(p);
    expect((q('[data-role=tag]') as HTMLInputElement).maxLength).toBe(500);
    click('[data-role=add]');
    expect((q('[data-role=edit-input]') as HTMLInputElement).maxLength).toBe(500);
    for (let i = 0; i < 4; i++) { type(qa('[data-role=edit-input]').at(-1)!, 'x'.repeat(500)); click('[data-role=add]'); }
    expect((q('[data-role=save]') as HTMLButtonElement).disabled).toBe(true);
    expect(q('[data-role=too-long]').textContent).toContain('2000');
  });
});
