// @vitest-environment happy-dom
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { renderMenu } from '../src/menu';
import { renderOptions } from '../src/options';
import { DEFAULT_SETTINGS } from '../src/lib/settings';
import type { Deck, Settings } from '../src/types';

let root: HTMLElement;
beforeEach(() => { document.body.innerHTML = '<div id="r"></div>'; root = document.getElementById('r')!; });
const q = (sel: string) => root.querySelector(sel) as HTMLElement;
const click = (sel: string) => q(sel).dispatchEvent(new MouseEvent('click', { bubbles: true }));

describe('menu thanh công cụ (E3)', () => {
  const handlers = () => ({ onToggleHost: vi.fn(), onSignIn: vi.fn(), onOpenWeb: vi.fn(), onOpenOptions: vi.fn(), onUpdate: vi.fn() });
  const state = (over = {}) => ({
    signedIn: true, email: 'a@x.com', host: 'news.test', hostEnabled: true, webUrl: 'https://web.test',
    summary: { due: 12, aiRemaining: 43, recent: [{ id: '1', word: 'bank', meaning_vi: '["bờ sông","ngân hàng"]', updated_at: 1 }] }, ...over });

  test('hiện tài khoản, số liệu, thẻ gần nhất', () => {
    renderMenu(root, state(), handlers());
    expect(root.textContent).toContain('a@x.com');
    expect(root.textContent).toContain('43');
    expect(root.textContent).toContain('12');
    expect(root.textContent).toContain('bank');
    expect(root.textContent).toContain('bờ sông');
  });
  test('số thẻ đến hạn và nút mở web đứng trước danh sách lưu gần nhất', () => {
    renderMenu(root, state(), handlers());
    expect(q('[data-role=due]').textContent).toContain('12');
    const open = q('[data-role=open-web]');
    expect(open.className).toBe('primary');
    expect(open.compareDocumentPosition(q('ul')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
  test('cài đặt là nút biểu tượng ở đầu menu; công tắc đúng nghĩa', () => {
    renderMenu(root, state(), handlers());
    const gear = q('[data-role=open-options]');
    expect(gear.getAttribute('aria-label')).toBe('Cài đặt');
    expect(gear.querySelector('svg')).toBeTruthy();
    expect(gear.compareDocumentPosition(q('[data-role=due]')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(q('[data-role=host-toggle]').getAttribute('role')).toBe('switch');
  });
  test('công tắc theo trang phản ánh trạng thái và gọi onToggleHost', () => {
    const h = handlers();
    renderMenu(root, state({ hostEnabled: false }), h);
    expect((q('[data-role=host-toggle]') as HTMLInputElement).checked).toBe(false);
    click('[data-role=host-toggle]');
    expect(h.onToggleHost).toHaveBeenCalledOnce();
  });
  test('trang không phải http(s) (host rỗng): không có công tắc', () => {
    renderMenu(root, state({ host: '' }), handlers());
    expect(q('[data-role=host-toggle]')).toBeNull();
  });
  test('chưa đăng nhập: chỉ còn nút đăng nhập', () => {
    const h = handlers();
    renderMenu(root, { signedIn: false, host: 'a.test', hostEnabled: true, webUrl: '' }, h);
    click('[data-role=signin]');
    expect(h.onSignIn).toHaveBeenCalledOnce();
    expect(q('[data-role=host-toggle]')).toBeNull();
  });
  test('webUrl trống thì không có nút mở web; có thì gọi onOpenWeb; nút cài đặt luôn có', () => {
    renderMenu(root, state({ webUrl: '' }), handlers());
    expect(q('[data-role=open-web]')).toBeNull();
    const h = handlers();
    renderMenu(root, state(), h);
    click('[data-role=open-web]'); click('[data-role=open-options]');
    expect(h.onOpenWeb).toHaveBeenCalledOnce();
    expect(h.onOpenOptions).toHaveBeenCalledOnce();
  });
  test('có bản mới thì hiện nút tải', () => {
    const hd = handlers();
    renderMenu(root, state({ update: '0.2.0' }), hd);
    const button = root.querySelector('[data-role=update]') as HTMLButtonElement;
    expect(button.textContent).toContain('0.2.0');
    button.click();
    expect(hd.onUpdate).toHaveBeenCalled();
    renderMenu(root, state(), hd);
    expect(root.querySelector('[data-role=update]')).toBeNull();
  });
  test('thiếu summary (mất mạng) vẫn vẽ phần còn lại; chữ độc là chữ', () => {
    renderMenu(root, state({ summary: undefined, loading: true }), handlers());
    expect(root.textContent).toContain('Đang tải');
    renderMenu(root, state({ summary: undefined, email: '<img src=x onerror=1>' }), handlers());
    expect(q('[data-role=host-toggle]')).toBeTruthy();
    expect(root.querySelector('img')).toBeNull();
    renderMenu(root, state({ summary: { due: 0, aiRemaining: 50, recent: [{ id: '1', word: '<script>x</script>', meaning_vi: 'không phải json', updated_at: 1 }] } }), handlers());
    expect(root.querySelector('script')).toBeNull();
    expect(root.textContent).toContain('<script>x</script>');
  });
});

describe('cài đặt (E4)', () => {
  const decks: Deck[] = [{ id: 'd1', name: 'Chung', is_default: 1 }, { id: 'd2', name: 'Báo', is_default: 0 }];
  const draw = (over: Partial<Settings> = {}) => {
    const onChange = vi.fn(); const onSignOut = vi.fn(); const onTestVoice = vi.fn();
    renderOptions(root, { ...DEFAULT_SETTINGS, ...over, decks, email: 'a@x.com', voices: [{ voiceURI: 'v-gb', name: 'Daniel', lang: 'en-GB' }] }, { onChange, onSignOut, onTestVoice });
    return { onChange, onSignOut, onTestVoice };
  };
  const set = (sel: string, value: string, event = 'change') => { (q(sel) as HTMLInputElement).value = value; q(sel).dispatchEvent(new Event(event, { bubbles: true })); };

  test('chọn giọng và nghe thử dùng đúng giọng đã chọn', () => {
    const { onChange, onTestVoice } = draw();
    set('[data-role=voice]', 'v-gb');
    expect(onChange).toHaveBeenLastCalledWith({ ...DEFAULT_SETTINGS, voiceURI: 'v-gb' });
    click('[data-role=test-voice]');
    expect(onTestVoice).toHaveBeenLastCalledWith({ ...DEFAULT_SETTINGS, voiceURI: 'v-gb' });
  });
  test('kiểu hiện popup có hai lựa chọn; đổi sang tự động gọi onChange đã chuẩn hoá', () => {
    const { onChange } = draw();
    const modes = () => [...q('[data-role=mode]').querySelectorAll('button')];
    expect(modes().map((o) => o.textContent)).toEqual(['Bấm icon', 'Tự động']);
    expect(modes().map((o) => o.getAttribute('aria-pressed'))).toEqual(['true', 'false']);
    modes()[1]!.click();
    expect(modes()[1]!.getAttribute('aria-pressed')).toBe('true');
    expect(onChange).toHaveBeenLastCalledWith({ ...DEFAULT_SETTINGS, mode: 'auto' });
  });
  test('thanh trượt N chỉ bật ở kiểu tự động, trong 200–2000', () => {
    draw();
    expect((q('[data-role=delay]') as HTMLInputElement).disabled).toBe(true);
    draw({ mode: 'auto', delayMs: 800 });
    const slider = q('[data-role=delay]') as HTMLInputElement;
    expect(slider.disabled).toBe(false);
    expect([slider.min, slider.max]).toEqual(['200', '2000']);
    expect(slider.value).toBe('800');
  });
  test('thanh trượt N hiện số ms và đổi theo khi kéo', () => {
    draw({ mode: 'auto', delayMs: 800 });
    expect(q('[data-role=delay-value]').textContent).toBe('800 ms');
    set('[data-role=delay]', '1500', 'input');
    expect(q('[data-role=delay-value]').textContent).toBe('1500 ms');
  });
  test('ô thêm trang có tên cho trình đọc màn hình', () => {
    draw();
    expect(q('[data-role=host-input]').getAttribute('aria-label')).toBe('Tên trang cần tắt');
  });
  test('đổi N và bộ mặc định gọi onChange', () => {
    const { onChange } = draw({ mode: 'auto' });
    set('[data-role=delay]', '1500', 'input');
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ delayMs: 1500 }));
    set('[data-role=deck]', 'd2');
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ defaultDeckId: 'd2' }));
  });
  test('công tắc Tô từ đã lưu gọi onChange', () => {
    const { onChange } = draw();
    expect((q('[data-role=highlight]') as HTMLInputElement).checked).toBe(true);
    (q('[data-role=highlight]') as HTMLInputElement).click();
    expect(onChange).toHaveBeenLastCalledWith({ ...DEFAULT_SETTINGS, highlight: false });
  });
  test('thêm và xoá trang đã tắt; thêm trùng không tạo dòng thứ hai; dán cả URL vẫn lấy host', () => {
    const { onChange } = draw({ disabledHosts: ['a.test'] });
    set('[data-role=host-input]', 'https://News.Test/path?x=1', 'input');
    click('[data-role=add-host]');
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ disabledHosts: ['a.test', 'news.test'] }));
    set('[data-role=host-input]', 'A.test', 'input');
    click('[data-role=add-host]');
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ disabledHosts: ['a.test', 'news.test'] }));
    click('[data-role=remove-host]');
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ disabledHosts: ['news.test'] }));
    expect(root.querySelectorAll('[data-role=remove-host]')).toHaveLength(1);
  });
  test('Enter ở ô thêm trang thì thêm; nút bỏ chặn ghi Bật lại; danh sách trống có lời nhắn', () => {
    const { onChange } = draw();
    expect(root.textContent).toContain('Chưa tắt trang nào');
    set('[data-role=host-input]', 'b.test', 'input');
    q('[data-role=host-input]').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ disabledHosts: ['b.test'] }));
    expect(q('[data-role=remove-host]').textContent).toBe('Bật lại');
    expect(q('[data-role=remove-host]').getAttribute('aria-label')).toBe('Bật lại trên b.test');
  });
  test('ghi nguồn từ điển theo giấy phép (popup không còn dòng nguồn)', () => {
    draw();
    expect(root.textContent).toContain('CC BY-SA 4.0');
    expect(root.querySelector('a')!.getAttribute('href')).toBe('https://github.com/skypediacode/english-vietnamese-dictionary');
  });
  test('đăng xuất', () => {
    const { onSignOut } = draw();
    click('[data-role=signout]');
    expect(onSignOut).toHaveBeenCalledOnce();
  });
});
