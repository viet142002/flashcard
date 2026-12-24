// @vitest-environment happy-dom
import { expect, test } from 'vitest';
import { pixelUrl, toNodes, type Node } from '../src/lib/article';

const flat = (nodes: Node[]): string => nodes.map((n) => (typeof n === 'string' ? n : `<${n.tag}${n.href ? ` ${n.href}` : ''}>${flat(n.children)}</${n.tag}>`)).join('');

test('bỏ script, style, iframe, ảnh cùng chữ bên trong', () => {
  expect(flat(toNodes('<p>a<script>x()</script><style>p{}</style><iframe>y</iframe><img src="z" onerror="x()">b</p><figure><img src="z"><figcaption>cap</figcaption></figure>'))).toBe('<p>ab</p><figcaption>cap</figcaption>'); // captions are the author\'s words
});

test('thẻ lạ giữ chữ con; h1 và h4 thành h2 và h3; thuộc tính bị bỏ', () => {
  expect(flat(toNodes('<div><span style="x">a</span></div><h1 onclick="x()">t</h1><h4>u</h4><ul><li><em>e</em><br></li></ul>'))).toBe('a<h2>t</h2><h3>u</h3><ul><li><em>e</em><br></br></li></ul>');
});

test('chỉ giữ link http(s) tuyệt đối', () => {
  expect(flat(toNodes('<p><a href="https://x.com/a">ok</a><a href="javascript:x()">js</a><a href="/rel">rel</a><a href=" JAVASCRIPT:x()">J</a></p>'))).toBe('<p><a https://x.com/a>ok</a>jsrelJ</p>');
});

test('pixel: chỉ nhận đúng bộ đếm của The Conversation', () => {
  const url = 'https://counter.theconversation.com/content/123/count.gif?distributor=republish-lightbox-basic';
  expect(pixelUrl(`<p>a</p><img src="https://evil.io/a.gif"><img src="${url}">`)).toBe(url);
  expect(pixelUrl('<img src="https://counter.theconversation.com.evil.io/content/1/count.gif">')).toBeNull();
  expect(pixelUrl('<img src="http://counter.theconversation.com/content/1/count.gif">')).toBeNull();
  expect(pixelUrl('<p>no image</p>')).toBeNull();
});
