import * as Clipboard from 'expo-clipboard';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { router } from 'expo-router';
import { useEffect, useEffectEvent, useMemo, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Field, Input, Notice } from '@/components/form';
import { ScreenHeader, useSheetTop } from '@/components/screen-header';
import { Button, Pnl, Rule, Segmented, Txt } from '@/components/ui';
import {
  convertFills,
  convertRows,
  detectDateOrder,
  detectDecimalMark,
  fieldsFor,
  guessLayout,
  guessMapping,
  mappingFor,
  parseCsv,
  type DateOrder,
  type DecimalMark,
  type FieldInfo,
  type ImportResult,
  type OpenPosition,
  type Layout,
  type Mapping,
} from '@/lib/csv';
import { useAuth } from '@/lib/auth';
import { formatDay } from '@/lib/dates';
import { takeIncomingFile, useIncomingFile } from '@/lib/incoming-file';
import { findAccount, findPositionsHeader, looksLikeMt5ReportFile, parseMt5Report, readReportRows } from '@/lib/mt5-report';
import { netPnl, type TradeInput } from '@/lib/pnl';
import { useTrades } from '@/lib/store';
import { Font, Size, Space, alpha, usePalette } from '@/lib/theme';

interface Loaded {
  name: string;
  headers: string[];
  rows: string[][];
  /** Worked out from every number in the file when it's picked. */
  decimal: DecimalMark;
}

interface LoadedReport {
  name: string;
  rows: string[][];
  /** Read from the report header; empty when the header didn't say. */
  account: string;
  accountFound: boolean;
}

function close() {
  if (router.canGoBack()) router.back();
  else router.replace('/trades');
}

/** Where a table comes from: a picked file, a file opened with Lotling from another app, or the clipboard. */
interface Source {
  kind: 'file' | 'paste';
  name: string;
  text: () => Promise<string>;
  /** Files only: MT5 reports are read as bytes. */
  bytes?: () => Promise<Uint8Array>;
  /** Runs once it's been read. */
  done?: () => void;
}

function pickedSource(asset: DocumentPicker.DocumentPickerAsset): Source {
  // The web gives a browser File; native gives a file:// copy in the cache.
  const web = Platform.OS === 'web' ? asset.file : undefined;
  if (web) return { kind: 'file', name: asset.name, text: () => web.text(), bytes: async () => new Uint8Array(await web.arrayBuffer()) };
  const file = new File(asset.uri);
  return { kind: 'file', name: asset.name, text: () => file.text(), bytes: () => file.bytes() };
}

/**
 * A file opened with Lotling from another app: on iOS a file:// copy in Documents/Inbox, deleted once
 * it's read; on Android a content:// link, named by the app that shared it.
 */
function openedSource(uri: string): Source {
  const file = new File(uri);
  let name = '';
  try {
    name = file.name;
  } catch {
    // Named from the link below.
  }
  if (!name) {
    try {
      name = decodeURIComponent(uri.slice(uri.lastIndexOf('/') + 1));
    } catch {
      name = '';
    }
  }
  return {
    kind: 'file',
    name: name || 'Opened file',
    text: () => file.text(),
    bytes: () => file.bytes(),
    done: () => {
      if (!uri.includes('/Inbox/')) return;
      try {
        file.delete();
      } catch {
        // iOS clears its inbox copies itself in time.
      }
    },
  };
}

/** For a file whose name doesn't say what it is: Excel workbooks are zips, and HTML starts with a tag. */
function startsLikeReport(bytes: Uint8Array) {
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) return true;
  // Skipping byte-order marks, the zero bytes of UTF-16 and whitespace.
  return String.fromCharCode(...bytes.subarray(0, 256)).replace(/[^\x21-\x7e]/g, '').startsWith('<');
}

export default function ImportScreen() {
  const p = usePalette();
  const insets = useSafeAreaInsets();
  const sheetTop = useSheetTop();
  const existing = useTrades((s) => s.trades);
  const addTrades = useTrades((s) => s.addTrades);
  const userId = useAuth((s) => s.session?.user.id);

  // Pull the latest from the server first, so trades the MT5 EA already sent count as duplicates.
  useEffect(() => {
    if (userId) void useTrades.getState().syncFor(userId);
  }, [userId]);

  const [report, setReport] = useState<LoadedReport | null>(null);
  const [file, setFile] = useState<Loaded | null>(null);
  const [mapping, setMapping] = useState<Mapping>({});
  const [layout, setLayout] = useState<Layout>('trades');
  const [dateOrder, setDateOrder] = useState<DateOrder>('mdy');
  const [dateOrderKnown, setDateOrderKnown] = useState(true);
  const [buySellPrices, setBuySellPrices] = useState(false);
  // Fills files: the positions (by key) that were open before the file, as answered for each.
  const [openBefore, setOpenBefore] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [imported, setImported] = useState<number | null>(null);
  /** True from picking a file until it's read: a big report can take a moment to unpack. */
  const [reading, setReading] = useState(false);

  const showTable = (source: Source, text: string) => {
    const rows = parseCsv(text);
    if (source.kind === 'paste' && (rows.length < 2 || rows[0].length < 3)) {
      setError('That doesn’t look like a table of trades. Copy the rows from a spreadsheet or your broker’s website, header line included, then paste again.');
      return;
    }
    if (rows.length < 2) {
      setError('That file has no rows under the header line. Export your trades as CSV and try again.');
      return;
    }
    setReport(null);
    const [headers, ...data] = rows;
    const guess = guessMapping(headers);
    const order = guess.date !== undefined ? detectDateOrder(data.map((r) => r[guess.date!] ?? '')) : null;
    const priceHeaders = [guess.entryPrice, guess.exitPrice].map((i) => (i === undefined ? '' : headers[i].toLowerCase()));
    setFile({ name: source.name, headers, rows: data, decimal: detectDecimalMark(data.flat()) });
    setMapping(guess);
    setLayout(guessLayout(guess));
    setDateOrder(order ?? 'mdy');
    setDateOrderKnown(order !== null);
    setBuySellPrices(priceHeaders.some((h) => h.includes('buy') || h.includes('sell')));
    setOpenBefore([]);
  };

  const load = async (source: Source) => {
    setError(null);
    setImported(null);
    setReading(true);
    try {
      // A name like "trades.csv" says what it is; Android can hand over a file without one.
      const named = /\.[a-z0-9]{2,5}$/i.test(source.name);
      const bytes = !named && source.bytes ? await source.bytes() : null;
      if (source.bytes && (looksLikeMt5ReportFile(source.name) || (bytes !== null && startsLikeReport(bytes)))) {
        const reportRows = readReportRows(bytes ?? (await source.bytes()), source.name);
        if (findPositionsHeader(reportRows) < 0) {
          setError('That file doesn’t look like an MT5 trade history report. In MT5 desktop, open History, right-click, choose Report, and save it as HTML or Excel.');
          return;
        }
        const account = findAccount(reportRows);
        setFile(null);
        setReport({ name: source.name, rows: reportRows, account: account ?? '', accountFound: account !== null });
        return;
      }
      showTable(source, await source.text());
    } catch {
      setError('Couldn’t read that file. Use a CSV, or an MT5 report saved as HTML or Excel.');
    } finally {
      setReading(false);
      source.done?.();
    }
  };

  const pick = async () => {
    if (reading) return;
    setError(null);
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: [
          'text/csv',
          'text/comma-separated-values',
          'text/plain',
          'text/tab-separated-values',
          'application/vnd.ms-excel',
          'text/html',
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        ],
        copyToCacheDirectory: true,
      });
      if (result.canceled) return;
      await load(pickedSource(result.assets[0]));
    } catch {
      setError('Couldn’t read that file. Use a CSV, or an MT5 report saved as HTML or Excel.');
    }
  };

  // Rows copied from a spreadsheet or a broker's website arrive tab-separated, which parseCsv reads.
  const paste = async () => {
    if (reading) return;
    setError(null);
    let text = '';
    try {
      text = await Clipboard.getStringAsync();
    } catch {
      // Treated as nothing to paste.
    }
    if (!text.trim()) {
      // iOS gives an empty clipboard when pasting isn't allowed, so the message covers both.
      setError('Nothing to paste. Copy the rows first, header line included, and allow pasting if asked.');
      return;
    }
    await load({ kind: 'paste', name: 'Pasted table', text: async () => text });
  };

  // A file opened with Lotling from another app, whether this screen was already open or not.
  const incoming = useIncomingFile((s) => s.uri);
  const openIncoming = useEffectEvent(() => {
    const uri = takeIncomingFile();
    if (uri) void load(openedSource(uri));
  });
  useEffect(() => {
    if (!incoming) return;
    // Started from a callback rather than the effect itself, so its state changes don't render twice.
    const timer = setTimeout(openIncoming, 0);
    return () => clearTimeout(timer);
  }, [incoming]);

  const fields = fieldsFor(layout);
  const used = mappingFor(mapping, layout);
  const missing = fields.filter((f) => f.required && used[f.key] === undefined);
  const ready = missing.length === 0;
  const result = useMemo(() => {
    if (!file || !ready) return null;
    const columns = mappingFor(mapping, layout);
    return layout === 'fills'
      ? convertFills(file.rows, columns, { dateOrder, decimal: file.decimal, openBefore }, existing)
      : convertRows(file.rows, columns, { dateOrder, buySellPrices, decimal: file.decimal }, existing);
  }, [file, mapping, layout, dateOrder, buySellPrices, openBefore, existing, ready]);
  const maybeOpenBefore = result?.maybeOpenBefore ?? [];
  // Dates written year first (2026-11-30) read only one way, so there's no format to choose.
  const yearFirst = useMemo(
    () => !!file && mapping.date !== undefined && file.rows.every((r) => /^\d{4}[-/.]\d/.test(r[mapping.date!] ?? '')),
    [file, mapping.date],
  );

  const runImport = (trades: TradeInput[]) => {
    if (trades.length === 0) return;
    addTrades(trades);
    setImported(trades.length);
  };

  const padding = { paddingTop: sheetTop, paddingBottom: insets.bottom + Space.xxl };

  if (imported !== null) {
    return (
      <ScrollView style={{ backgroundColor: p.paper }} contentContainerStyle={[styles.content, padding]}>
        <ScreenHeader title="Import done" onClose={close} />
        <Txt variant="body" color={p.muted}>
          {imported} {imported === 1 ? 'trade was' : 'trades were'} added to your account. They’re saved on this phone now and upload
          in the background.
        </Txt>
        <Button
          label="See my trades"
          onPress={() => {
            close();
            router.navigate('/trades');
          }}
        />
      </ScrollView>
    );
  }

  return (
    <ScrollView style={{ backgroundColor: p.paper }} contentContainerStyle={[styles.content, padding]} keyboardShouldPersistTaps="handled">
      <ScreenHeader title="Import trades" onClose={close} closeLabel="Close without importing" />

      {report ? (
        <ReportImport report={report} onChange={setReport} onChooseAnother={pick} onImport={runImport} existing={existing} error={error} />
      ) : !file ? (
        <>
          <Txt variant="bodyStrong">From MetaTrader 5</Txt>
          <Txt variant="body" color={p.muted}>
            In MT5 for desktop, open the History tab, right-click, choose Report and save it as HTML or Excel. Pick that file here.
            Positions already in your account (for example sent by the MT5 EA) are skipped, so importing the same report twice is
            safe.
          </Txt>
          <Txt variant="bodyStrong">From any other broker</Txt>
          <Txt variant="body" color={p.muted}>
            Export your trade history as a CSV file with a header line. Either kind works: one row per trade, with entry and exit
            prices, or one row per buy or sell, the way most brokers export fills. Buys and sells are paired into trades for you.
          </Txt>
          <Notice message={error} />
          <Button label={reading ? 'Reading…' : 'Choose a file'} onPress={pick} disabled={reading} />
          <Button label="Paste a table" kind="secondary" onPress={paste} disabled={reading} />
          <Txt variant="small">
            Paste works with rows copied from a spreadsheet or your broker’s website, header line included.
            {Platform.OS === 'web'
              ? ''
              : ' You can also open a CSV, HTML or Excel file with Lotling straight from Files, Mail or your downloads.'}
          </Txt>
        </>
      ) : (
        <>
          <View style={[styles.fileRow, { backgroundColor: p.surface }]}>
            <View style={styles.flex}>
              <Txt variant="bodyStrong" numberOfLines={1}>
                {file.name}
              </Txt>
              <Txt variant="small">
                {file.rows.length} {file.rows.length === 1 ? 'row' : 'rows'}, {file.headers.length} columns
              </Txt>
            </View>
            <Pressable accessibilityRole="button" onPress={pick} hitSlop={8} disabled={reading}>
              <Txt variant="smallStrong" color={p.accent}>
                {reading ? 'Reading…' : 'Choose another'}
              </Txt>
            </Pressable>
          </View>
          {/* A second file that can't be read keeps this one, and says why here. */}
          <Notice message={error} />

          <View style={styles.option}>
            <Txt variant="smallStrong">Each row in the file is</Txt>
            <Segmented
              options={[
                { key: 'trades', label: 'A whole trade' },
                { key: 'fills', label: 'One buy or sell' },
              ]}
              value={layout}
              onChange={setLayout}
            />
            <Txt variant="tiny">
              {layout === 'fills'
                ? 'Each symbol’s buys and sells are paired in time order. A trade lasts until the position is back to zero, with adds and partial exits averaged into its prices.'
                : 'Each row has its own entry and exit price.'}
            </Txt>
          </View>

          <Txt variant="h3">Match the columns</Txt>
          <Txt variant="small">We matched what we could by name. Tap a column to change it.</Txt>
          {fields.map((field) => (
            <ColumnPicker
              key={field.key}
              field={field}
              headers={file.headers}
              sample={file.rows[0]}
              value={used[field.key]}
              taken={used}
              onChange={(i) => setMapping((m) => ({ ...m, [field.key]: i }))}
            />
          ))}

          {mapping.date !== undefined && !yearFirst && (
            <View style={styles.option}>
              <Txt variant="smallStrong">Date format{dateOrderKnown ? '' : ', please check'}</Txt>
              <Segmented
                options={[
                  { key: 'mdy', label: 'Month first (11/30)' },
                  { key: 'dmy', label: 'Day first (30/11)' },
                ]}
                value={dateOrder}
                onChange={setDateOrder}
              />
            </View>
          )}

          {layout === 'trades' && (
            <View style={styles.option}>
              <Txt variant="smallStrong">The price columns are</Txt>
              <Segmented
                options={[
                  { key: 'entry', label: 'Entry and exit' },
                  { key: 'buysell', label: 'Buy and sell' },
                ]}
                value={buySellPrices ? 'buysell' : 'entry'}
                onChange={(v) => setBuySellPrices(v === 'buysell')}
              />
              <Txt variant="tiny">With buy and sell prices, a short’s sell price is used as its entry.</Txt>
            </View>
          )}

          {layout === 'fills' && maybeOpenBefore.length > 0 && (
            <View style={styles.option}>
              <Txt variant="smallStrong">
                {listSymbols(maybeOpenBefore.map((o) => o.symbol))} {maybeOpenBefore.length === 1 ? 'doesn’t' : 'don’t'} end flat in this file. For{' '}
                {maybeOpenBefore.length === 1 ? 'it' : 'each'}, was the position
              </Txt>
              {/* Each symbol has its own answer: one can have been held before the file while another is still open after it. */}
              {maybeOpenBefore.map((o) => {
                const key = o.key ?? o.symbol;
                const before = openBefore.includes(key);
                return (
                  <View key={key} style={styles.openBefore}>
                    {maybeOpenBefore.length > 1 && <Txt variant="small">{o.symbol}</Txt>}
                    <Segmented
                      options={[
                        { key: 'after', label: 'Still open at the end' },
                        { key: 'before', label: 'Open before the file' },
                      ]}
                      value={before ? 'before' : 'after'}
                      onChange={(v) => setOpenBefore((keys) => (v === 'before' ? [...keys.filter((k) => k !== key), key] : keys.filter((k) => k !== key)))}
                    />
                    {before && (
                      <Txt variant="tiny">
                        Opened before the first row ({o.side} {o.quantity}). The buys and sells that close it are left out, since its entry isn’t in the file.
                      </Txt>
                    )}
                  </View>
                );
              })}
              <Txt variant="tiny">
                Pick “Open before the file” if the first buy or sell closed something you already held. Otherwise the trades are paired the wrong way round.
              </Txt>
            </View>
          )}

          <Rule />

          {missing.length > 0 ? (
            <Notice message={`Pick a column for ${missing.map((f) => f.label.toLowerCase()).join(', ')} to continue.`} />
          ) : result ? (
            <Preview result={result} />
          ) : null}

          <Button
            label={result && result.trades.length > 0 ? `Import ${result.trades.length} ${result.trades.length === 1 ? 'trade' : 'trades'}` : 'Nothing to import'}
            onPress={() => result && runImport(result.trades)}
            disabled={!result || result.trades.length === 0}
          />
        </>
      )}
    </ScrollView>
  );
}

/** Preview and import for an MT5 trade history report, matched to the account by MT5 position number. */
function ReportImport({
  report,
  onChange,
  onChooseAnother,
  onImport,
  existing,
  error,
}: {
  report: LoadedReport;
  onChange: (r: LoadedReport) => void;
  onChooseAnother: () => void;
  onImport: (trades: TradeInput[]) => void;
  existing: { externalId: string | null }[];
  error: string | null;
}) {
  const p = usePalette();
  const account = report.account.trim();
  const accountValid = /^\d{3,}$/.test(account);

  const preview = useMemo(() => {
    if (!accountValid) return null;
    const parsed = parseMt5Report(report.rows, account);
    const known = new Set(existing.map((t) => t.externalId).filter(Boolean));
    const seen = new Set<string>();
    const fresh: TradeInput[] = [];
    let duplicates = 0;
    for (const t of parsed.trades) {
      if (known.has(t.externalId) || seen.has(t.externalId!)) duplicates += 1;
      else {
        seen.add(t.externalId!);
        fresh.push(t);
      }
    }
    return { trades: fresh, duplicates, skipped: parsed.skipped };
  }, [report.rows, account, accountValid, existing]);

  return (
    <>
      <View style={[styles.fileRow, { backgroundColor: p.surface }]}>
        <View style={styles.flex}>
          <Txt variant="bodyStrong" numberOfLines={1}>
            {report.name}
          </Txt>
          <Txt variant="small">MetaTrader 5 trade history report</Txt>
        </View>
        <Pressable accessibilityRole="button" onPress={onChooseAnother} hitSlop={8}>
          <Txt variant="smallStrong" color={p.accent}>
            Choose another
          </Txt>
        </Pressable>
      </View>

      <Field
        label="MT5 account number"
        hint={report.accountFound ? 'From the report' : 'Not in the report, please type it'}
        error={account && !accountValid ? 'Use the account (login) number shown in MT5.' : undefined}>
        <Input
          value={report.account}
          onChangeText={(v) => onChange({ ...report, account: v.replace(/\D/g, '') })}
          accessibilityLabel="MT5 account number"
          placeholder="e.g. 51234567"
          keyboardType="number-pad"
        />
      </Field>
      <Txt variant="tiny">
        Together with each position number, this is how the app recognises trades it already has, whether they came from the EA or
        an earlier import.
      </Txt>

      <Notice message={error} />
      <Rule />

      {preview ? (
        <Preview result={{ trades: preview.trades, duplicates: preview.duplicates, skipped: preview.skipped.map((s) => ({ line: s.line, reason: s.reason })) }} />
      ) : (
        <Notice message="Enter the MT5 account number to see what will be imported." tone="info" />
      )}

      <Button
        label={preview && preview.trades.length > 0 ? `Import ${preview.trades.length} ${preview.trades.length === 1 ? 'trade' : 'trades'}` : 'Nothing new to import'}
        onPress={() => preview && onImport(preview.trades)}
        disabled={!preview || preview.trades.length === 0}
      />
    </>
  );
}

function ColumnPicker({
  field,
  headers,
  sample,
  value,
  taken,
  onChange,
}: {
  field: FieldInfo;
  headers: string[];
  sample: string[] | undefined;
  value: number | undefined;
  taken: Mapping;
  onChange: (i: number | undefined) => void;
}) {
  const p = usePalette();
  const usedElsewhere = new Set(Object.entries(taken).filter(([k]) => k !== field.key).map(([, i]) => i));
  const options: { i: number | undefined; label: string }[] = [
    ...(field.required ? [] : [{ i: undefined, label: 'Not in file' }]),
    ...headers.map((h, i) => ({ i, label: h || `Column ${i + 1}` })),
  ];
  const example = value !== undefined ? sample?.[value] : undefined;

  return (
    <View style={styles.picker}>
      <View style={styles.pickerHead}>
        <Txt variant="smallStrong">
          {field.label}
          {field.required ? '' : ' (optional)'}
        </Txt>
        {example ? (
          <Txt variant="tiny" numberOfLines={1} style={styles.example}>
            e.g. {example}
          </Txt>
        ) : null}
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        {options.map((o) => {
          const selected = o.i === value;
          const dim = o.i !== undefined && usedElsewhere.has(o.i) && !selected;
          return (
            <Pressable
              key={o.i ?? 'none'}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              accessibilityLabel={`${field.label}: ${o.label}`}
              onPress={() => onChange(o.i)}
              style={[
                styles.chip,
                selected
                  ? { backgroundColor: p.accent, borderColor: p.accent }
                  : { borderColor: p.rule, backgroundColor: p.surface, opacity: dim ? 0.45 : 1 },
              ]}>
              <Txt style={[styles.chipText, { color: selected ? p.onAccent : p.ink }]} numberOfLines={1}>
                {o.label}
              </Txt>
            </Pressable>
          );
        })}
      </ScrollView>
      {field.hint ? <Txt variant="tiny">{field.hint}</Txt> : null}
    </View>
  );
}

/** "AAPL (long 100), TSLA (short 5) and 3 more" */
function describePositions(positions: OpenPosition[]): string {
  const shown = positions.slice(0, 4).map((o) => `${o.symbol} (${o.side} ${o.quantity})`).join(', ');
  return positions.length > 4 ? `${shown} and ${positions.length - 4} more` : shown;
}

/** "AAPL", "AAPL and TSLA", "AAPL, TSLA, MSFT and 2 more" */
function listSymbols(symbols: string[]): string {
  if (symbols.length === 1) return symbols[0];
  if (symbols.length <= 3) return `${symbols.slice(0, -1).join(', ')} and ${symbols.at(-1)}`;
  return `${symbols.slice(0, 3).join(', ')} and ${symbols.length - 3} more`;
}

function Preview({ result }: { result: ImportResult }) {
  const p = usePalette();
  const firstFew = result.trades.slice(0, 3);
  const open = result.open ?? [];
  return (
    <View style={styles.preview}>
      <Txt variant="bodyStrong">
        {result.trades.length} {result.trades.length === 1 ? 'trade' : 'trades'} ready to import
      </Txt>
      {result.fills !== undefined && (
        <Txt variant="small">
          Paired from {result.fills} {result.fills === 1 ? 'buy or sell' : 'buys and sells'}.
        </Txt>
      )}
      {result.oneWay && (
        <Notice
          tone="info"
          message="Every row reads as the same direction, so nothing closes. Pick the column that says buy or sell, or check that sells have negative quantities."
        />
      )}
      {open.length > 0 && (
        <Txt variant="small">
          Still open at the end of the file, so left out until they close: {describePositions(open)}. Import a later file once they’re
          closed.
        </Txt>
      )}
      {!!result.carriedFills && (
        <Txt variant="small">
          {result.carriedFills} {result.carriedFills === 1 ? 'buy or sell closes a position' : 'buys and sells close positions'} opened before
          this file, so {result.carriedFills === 1 ? 'it’s' : 'they’re'} left out.
        </Txt>
      )}
      {result.duplicates > 0 && (
        <Txt variant="small">
          {result.fills !== undefined
            ? `${result.duplicates} ${result.duplicates === 1 ? 'trade matches one' : 'trades match ones'} already in your account and will be skipped.`
            : `${result.duplicates} ${result.duplicates === 1 ? 'row matches a trade' : 'rows match trades'} already in your account and will be skipped.`}
        </Txt>
      )}
      {result.skipped.length > 0 && (
        <View style={[styles.skipped, { backgroundColor: alpha(p.loss, 0.08), borderColor: alpha(p.loss, 0.3) }]}>
          <Txt variant="smallStrong" color={p.loss}>
            {result.skipped.length} {result.skipped.length === 1 ? 'row' : 'rows'} can’t be imported
          </Txt>
          {result.skipped.slice(0, 5).map((s) => (
            <Txt key={s.line} variant="small" color={p.ink}>
              Line {s.line}: {s.reason}
            </Txt>
          ))}
          {result.skipped.length > 5 && <Txt variant="small">and {result.skipped.length - 5} more</Txt>}
        </View>
      )}
      {firstFew.length > 0 && (
        <View style={[styles.sample, { backgroundColor: p.surface }]}>
          <Txt variant="tiny">First trades in the file</Txt>
          {firstFew.map((t, i) => (
            <View key={i} style={styles.sampleRow}>
              <Txt variant="bodyStrong" style={styles.sampleSymbol}>
                {t.symbol}
              </Txt>
              <Txt variant="small" style={styles.flex}>
                {t.side === 'long' ? 'Long' : 'Short'} {t.quantity}, {formatDay(t.date)}
              </Txt>
              <Pnl value={netPnl(t)} size={Size.body + 2} />
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: Space.gutter,
    gap: Space.lg,
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
  },
  flex: {
    flex: 1,
  },
  fileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
    borderRadius: 12,
    padding: Space.md,
  },
  picker: {
    gap: 6,
  },
  pickerHead: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: Space.md,
  },
  example: {
    flexShrink: 1,
  },
  chips: {
    gap: 6,
    paddingRight: Space.gutter,
  },
  chip: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
    maxWidth: 220,
  },
  chipText: {
    fontFamily: Font.bodySemi,
    fontSize: Size.small,
  },
  option: {
    gap: 6,
  },
  openBefore: {
    gap: 4,
    marginTop: Space.xs,
  },
  preview: {
    gap: Space.sm,
  },
  skipped: {
    borderWidth: 1,
    borderRadius: 12,
    padding: Space.md,
    gap: 2,
  },
  sample: {
    borderRadius: 12,
    padding: Space.md,
    gap: Space.sm,
  },
  sampleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
  },
  sampleSymbol: {
    fontFamily: Font.figuresBold,
    fontSize: Size.h3,
    minWidth: 56,
  },
});
