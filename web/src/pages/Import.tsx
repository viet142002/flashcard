import { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { StarterSet } from '../components/StarterSet';
import { State } from '../components/State';
import { parseTable, readSource, type Delimiter, type Row, type Source } from '../lib/csv';
import type { DeckWithCount, ImportReport, OnDuplicate, Store } from '../lib/store';
import { headerMapping, MAX_BYTES, MAX_ROWS, toAnkiFile, toCsvFile, toImportRows, type Field } from '../lib/transfer';
import { useLive } from '../lib/useLive';

const FIELDS: [Field, string][] = [
  ['word', 'Từ'], ['meaning', 'Nghĩa'], ['ipa', 'Phiên âm'], ['example', 'Ví dụ'], ['source_sentence', 'Câu gốc'],
  ['sentence_vi', 'Dịch câu'], ['source_url', 'Link'], ['tags', 'Tag'], ['skip', 'Bỏ qua'],
];
const TOO_BIG = 'Dữ liệu vượt quá 10 MB. Hãy chia nhỏ rồi nhập từng phần.';
const message = (e: unknown) => (e instanceof Error ? e.message : 'Có lỗi xảy ra.');

function saveFile(name: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: 'text/plain;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

export function ImportPage({ store, download = saveFile, loadStarter }: { store: Store; download?(name: string, content: string): void; loadStarter?(): Promise<string> }) {
  const decks = useLive(async () => ({ decks: await store.listDecks() }), [store]);
  return (
    <>
      <div className="row" style={{ marginBottom: '1rem' }}>
        <h1 className="grow" style={{ margin: 0 }}>Nhập và xuất</h1>
        <Link to="/cards">Về danh sách thẻ</Link>
      </div>
      <State loading={decks.loading} error={decks.error} onRetry={decks.retry} emptyView={null}>
        {decks.data && <>
          <StarterSet store={store} load={loadStarter} />
          <ImportSection store={store} decks={decks.data.decks} />
          <ExportSection store={store} decks={decks.data.decks} download={download} />
        </>}
      </State>
    </>
  );
}

function ImportSection({ store, decks }: { store: Store; decks: DeckWithCount[] }) {
  const [text, setText] = useState('');
  const [fileError, setFileError] = useState('');
  const [delimiter, setDelimiter] = useState<Delimiter | ''>('');
  const [header, setHeader] = useState<boolean | null>(null); // null: detect
  const [picked, setPicked] = useState<Record<number, Field>>({});
  const [deckId, setDeckId] = useState('');
  const [onDuplicate, setOnDuplicate] = useState<OnDuplicate>('skip');
  const [report, setReport] = useState<ImportReport | null>(null);
  const [saveError, setSaveError] = useState('');
  const [busy, setBusy] = useState(false);
  const running = useRef(false);

  // New content means the old column choices no longer apply.
  function load(next: string) {
    setText(next); setDelimiter(''); setHeader(null); setPicked({}); setReport(null); setSaveError(''); setFileError('');
  }
  async function readFile(file: File | undefined) {
    if (!file) return;
    load('');
    if (file.size > MAX_BYTES) { setFileError(TOO_BIG); return; }
    try {
      const content = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
      if (content.includes('\0')) throw new Error('not utf-8');
      load(content);
    } catch {
      setFileError('File không phải UTF-8. Hãy lưu lại dạng UTF-8.');
    }
  }

  const parsed = useMemo((): { error: string } | { source: Source; rows: Row[] } => {
    if (new Blob([text]).size > MAX_BYTES) return { error: TOO_BIG };
    try {
      const source = readSource(text);
      return { source, rows: parseTable(source.body, delimiter || source.delimiter, source.skipped) };
    } catch (e) {
      return { error: message(e) };
    }
  }, [text, delimiter]);

  const rows = 'rows' in parsed ? parsed.rows : [];
  const source = 'source' in parsed ? parsed.source : null;
  // Anki exports have no title row, so a card such as "word / nghĩa" must not be taken for one.
  const detected = rows.length && !source?.anki ? headerMapping(rows[0].cells) : null;
  const hasHeader = header ?? detected !== null;
  const width = rows.reduce((n, r) => Math.max(n, r.cells.length), 2);
  // Default: the Anki tags column, then Từ and Nghĩa on the first two columns that carry card content.
  const free = Array.from({ length: width }, (_, i) => i).filter((i) => i !== source?.tagsColumn && !source?.skipColumns.includes(i));
  const mapping: Field[] = Array.from({ length: width }, (_, i) =>
    picked[i] ?? (hasHeader && detected ? detected[i] ?? 'skip' : i === source?.tagsColumn ? 'tags' : i === free[0] ? 'word' : i === free[1] ? 'meaning' : 'skip'));
  const data = hasHeader ? rows.slice(1) : rows;
  // Cleaning every cell is slow for a large file, so it only reruns when the content or the columns change.
  const items = useMemo(() => (source ? toImportRows(data, mapping, source) : []), [parsed, hasHeader, mapping.join()]);
  const mapped = mapping.includes('word') && mapping.includes('meaning');
  const error = fileError || ('error' in parsed ? parsed.error : data.length > MAX_ROWS ? 'Mỗi lần nhập tối đa 1.000 dòng.' : saveError);
  const target = deckId || decks.find((d) => d.is_default)?.id || decks[0]?.id || '';
  const columns = mapping.map((f, i) => ({ f, i })).filter((c) => c.f !== 'skip');
  async function run() {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    try {
      const result = await store.importCards(items, { deckId: target, onDuplicate });
      load('');
      setReport(result);
    } catch (e) {
      setSaveError(message(e));
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  return (
    <section className="card stack">
      <h2>Nhập</h2>
      <p className="muted">Nhận file CSV, TSV, TXT (Anki: “Notes in Plain Text”) hoặc chữ copy từ phần Export của Quizlet.</p>
      <label className="file-button">Chọn file <input type="file" accept=".csv,.tsv,.txt" onChange={(e) => { void readFile(e.target.files?.[0]); e.target.value = ''; }} /></label>
      <label>Hoặc dán vào đây <textarea rows={5} value={text} onChange={(e) => load(e.target.value)} /></label>
      {error && <p role="alert" className="error">{error}</p>}
      {report && (
        <div role="status">
          <p>Tạo mới {report.created}, thêm nghĩa {report.merged}, bỏ qua {report.skipped}.</p>
          {report.errors.length > 0 && <ul className="error">{report.errors.map((e) => <li key={e.line}>Dòng {e.line}: {e.reason}</li>)}</ul>}
        </div>
      )}
      {source && rows.length > 0 && (
        <>
          <label>Dấu phân cách
            <select value={delimiter || source.delimiter} onChange={(e) => { setDelimiter(e.target.value as Delimiter); setPicked({}); }}>
              <option value={'\t'}>Tab</option><option value=",">Phẩy</option><option value=";">Chấm phẩy</option>
            </select>
          </label>
          <label className="check"><input type="checkbox" checked={hasHeader} onChange={(e) => { setHeader(e.target.checked); setPicked({}); }} /> Dòng đầu là tiêu đề</label>
          <div className="filters">
            {mapping.map((f, i) => (
              <label key={i}>Cột {i + 1}
                <select value={f} onChange={(e) => setPicked((p) => ({ ...p, [i]: e.target.value as Field }))}>
                  {FIELDS.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
                </select>
              </label>
            ))}
          </div>
          <div className="preview">
            <table>
              <thead><tr>{columns.map(({ f, i }) => <th key={i}>{FIELDS.find(([v]) => v === f)![1]}</th>)}</tr></thead>
              <tbody>{items.slice(0, 5).map((item) => <tr key={item.line}>{columns.map(({ f, i }) => <td key={i}>{f === 'meaning' ? item.meanings.join('; ') : item[f as Exclude<Field, 'meaning' | 'skip'>]}</td>)}</tr>)}</tbody>
            </table>
          </div>
          <p className="muted">Xem trước {Math.min(5, data.length)} trên {data.length} dòng.</p>
          <label>Bộ đích
            <select value={target} onChange={(e) => setDeckId(e.target.value)}>
              {decks.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </label>
          <fieldset>
            <legend>Từ trùng</legend>
            {([['skip', 'Bỏ qua'], ['merge', 'Thêm nghĩa vào thẻ cũ'], ['new', 'Tạo thẻ mới']] as const).map(([value, name]) => (
              <label key={value} className="check"><input type="radio" name="dup" checked={onDuplicate === value} onChange={() => setOnDuplicate(value)} /> {name}</label>
            ))}
          </fieldset>
          {!mapped && <p className="muted">Cần chọn cột Từ và cột Nghĩa.</p>}
          <button className="primary" disabled={busy || !mapped || !target || !data.length || data.length > MAX_ROWS} onClick={() => void run()}>Nhập</button>
        </>
      )}
    </section>
  );
}

function ExportSection({ store, decks, download }: { store: Store; decks: DeckWithCount[]; download(name: string, content: string): void }) {
  const [deckId, setDeckId] = useState('');
  const { data, error, loading, retry } = useLive(async () => ({ cards: await store.listCards({ deckId: deckId || undefined }) }), [store, deckId]);
  const none = !data?.cards.length;
  return (
    <section className="card stack">
      <h2>Xuất</h2>
      <label>Bộ cần xuất
        <select value={deckId} onChange={(e) => setDeckId(e.target.value)}>
          <option value="">Tất cả bộ</option>
          {decks.map((d) => <option key={d.id} value={d.id}>{d.name} ({d.count})</option>)}
        </select>
      </label>
      <State loading={loading} error={error} onRetry={retry} empty={none} emptyView={<p className="muted">Chưa có thẻ để xuất</p>}>
        <p className="muted">{data?.cards.length} thẻ. File không chứa lịch ôn.</p>
      </State>
      <div className="row">
        <button disabled={loading || none} onClick={() => download('the.csv', toCsvFile(data!.cards))}>Tải CSV</button>
        <button disabled={loading || none} onClick={() => download('the-anki.txt', toAnkiFile(data!.cards))}>Tải TSV cho Anki</button>
      </div>
    </section>
  );
}
