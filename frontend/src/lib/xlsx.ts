/**
 * Écriture d'un classeur Excel (.xlsx) sans dépendance : quelques fichiers XML dans une archive ZIP non compressée.
 * Le texte est écrit en « chaîne en ligne » : il n'est jamais interprété comme une formule.
 */
export type Cell = string | number | null | undefined

export interface Sheet {
  /** 31 caractères au plus, sans []:*?/\ */
  name: string
  /** Largeurs de colonnes, en caractères. */
  widths: number[]
  rows: Cell[][]
  /** Numéros (à partir de 0) des lignes en gras. */
  bold?: number[]
}

const escapeXml = (s: string) =>
  s
    // Caractères de contrôle interdits en XML.
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')

function columnName(index: number): string {
  let n = index + 1
  let name = ''
  while (n > 0) {
    name = String.fromCharCode(65 + ((n - 1) % 26)) + name
    n = Math.floor((n - 1) / 26)
  }
  return name
}

// Styles : 0 normal, 1 gras, 2 nombre entier, 3 nombre entier gras, 4 décimal, 5 décimal gras, 6 texte à la ligne.
function styleOf(value: Cell, bold: boolean): number {
  if (typeof value === 'number') return (Number.isInteger(value) ? 2 : 4) + (bold ? 1 : 0)
  if (bold) return 1
  return typeof value === 'string' && value.includes('\n') ? 6 : 0
}

function sheetXml(sheet: Sheet): string {
  const cols = sheet.widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')
  const rows = sheet.rows
    .map((row, r) => {
      const bold = sheet.bold?.includes(r) ?? false
      const cells = row
        .map((value, c) => {
          if (value === null || value === undefined || value === '') return ''
          const attrs = `r="${columnName(c)}${r + 1}" s="${styleOf(value, bold)}"`
          return typeof value === 'number'
            ? `<c ${attrs}><v>${value}</v></c>`
            : `<c ${attrs} t="inlineStr"><is><t xml:space="preserve">${escapeXml(value)}</t></is></c>`
        })
        .join('')
      return `<row r="${r + 1}">${cells}</row>`
    })
    .join('')
  return `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cols>${cols}</cols><sheetData>${rows}</sheetData><pageSetup orientation="landscape" paperSize="9"/></worksheet>`
}

const STYLES =
  '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
  '<numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0.###"/></numFmts>' +
  '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>' +
  '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
  '<borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs>' +
  '<cellXfs count="7"><xf xfId="0"/><xf fontId="1" xfId="0" applyFont="1"/>' +
  '<xf numFmtId="3" xfId="0" applyNumberFormat="1"/><xf numFmtId="3" fontId="1" xfId="0" applyNumberFormat="1" applyFont="1"/>' +
  '<xf numFmtId="164" xfId="0" applyNumberFormat="1"/><xf numFmtId="164" fontId="1" xfId="0" applyNumberFormat="1" applyFont="1"/>' +
  '<xf xfId="0" applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf></cellXfs>' +
  '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

/** Archive ZIP « stockée » (sans compression). */
function zip(files: Array<[string, string]>): Uint8Array {
  const encoder = new TextEncoder()
  const locals: number[][] = []
  const chunks: Uint8Array[] = []
  const central: Uint8Array[] = []
  const bytesOf = (values: Array<[number, 2 | 4]>) => {
    const out: number[] = []
    for (const [v, size] of values) for (let i = 0; i < size; i++) out.push((v >>> (8 * i)) & 0xff)
    return out
  }
  let offset = 0
  for (const [path, content] of files) {
    const name = encoder.encode(path)
    const data = encoder.encode(content)
    const crc = crc32(data)
    // Version 2.0, drapeau UTF-8, méthode 0, date fixe (1er janvier 1980).
    const common: Array<[number, 2 | 4]> = [[20, 2], [0x0800, 2], [0, 2], [0, 2], [0x21, 2], [crc, 4], [data.length, 4], [data.length, 4], [name.length, 2], [0, 2]]
    const local = bytesOf([[0x04034b50, 4], ...common])
    locals.push(local)
    chunks.push(Uint8Array.from(local), name, data)
    central.push(Uint8Array.from(bytesOf([[0x02014b50, 4], [20, 2], ...common, [0, 2], [0, 2], [0, 2], [0, 4], [offset, 4]])), name)
    offset += local.length + name.length + data.length
  }
  const centralSize = central.reduce((n, c) => n + c.length, 0)
  const end = Uint8Array.from(bytesOf([[0x06054b50, 4], [0, 2], [0, 2], [files.length, 2], [files.length, 2], [centralSize, 4], [offset, 4], [0, 2]]))
  const all = [...chunks, ...central, end]
  const out = new Uint8Array(all.reduce((n, c) => n + c.length, 0))
  let at = 0
  for (const c of all) {
    out.set(c, at)
    at += c.length
  }
  return out
}

export function buildXlsx(sheets: Sheet[]): Uint8Array {
  const main = 'application/vnd.openxmlformats-officedocument.spreadsheetml'
  const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
  const relationships = (items: string) => `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${items}</Relationships>`
  return zip([
    [
      '[Content_Types].xml',
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        `<Override PartName="/xl/workbook.xml" ContentType="${main}.sheet.main+xml"/>` +
        `<Override PartName="/xl/styles.xml" ContentType="${main}.styles+xml"/>` +
        sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${main}.worksheet+xml"/>`).join('') +
        '</Types>',
    ],
    ['_rels/.rels', relationships(`<Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/>`)],
    [
      'xl/workbook.xml',
      `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${rel}"><sheets>` +
        sheets.map((s, i) => `<sheet name="${escapeXml(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('') +
        '</sheets></workbook>',
    ],
    [
      'xl/_rels/workbook.xml.rels',
      relationships(
        sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${rel}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('') +
          `<Relationship Id="rId${sheets.length + 1}" Type="${rel}/styles" Target="styles.xml"/>`,
      ),
    ],
    ['xl/styles.xml', STYLES],
    ...sheets.map((s, i): [string, string] => [`xl/worksheets/sheet${i + 1}.xml`, sheetXml(s)]),
  ])
}