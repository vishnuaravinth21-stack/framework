import { Text } from 'domhandler'
import type { ChildNode, Element } from 'domhandler'
import type { FilterFunction } from './defaults.ts'
import { parse, serialize } from '../../utils/ast/index.ts'
import { protectMarkers } from '../../utils/output-markers.ts'
import { defaults } from './defaults.ts'

export type { FilterFunction } from './defaults.ts'
export type FiltersConfig = false | Record<string, (str: string, value: string) => string>

const WHOLE_TEXT_FILTERS = new Set([
  'size',
  'ceil',
  'floor',
  'round',
  'minus',
  'plus',
  'multiply',
  'times',
  'divide-by',
  'divide',
  'modulo',
])

/**
 * Process children before parents so nested filter elements work correctly.
 */
function walkBottomUp(nodes: ChildNode[], callback: (node: ChildNode) => void): void {
  for (const node of nodes.slice()) {
    if ('children' in node && node.children?.length) {
      walkBottomUp(node.children as ChildNode[], callback)
    }

    callback(node)
  }
}

/**
 * Collect all text nodes within a subtree in document order.
 */
function collectTextNodes(nodes: ChildNode[], result: Text[] = []): Text[] {
  for (const node of nodes) {
    if (node.type === 'text') {
      result.push(node as Text)
    } else if ('children' in node && node.children?.length) {
      collectTextNodes(node.children as ChildNode[], result)
    }
  }

  return result
}

/**
 * Convert a filter output string into DOM child nodes, preserving entity
 * strings when the result contains no HTML markup.
 */
function toNodes(content: string, parent: Element): ChildNode[] {
  if (content === '') return []

  if (/<[a-z/!]/i.test(content)) {
    const nodes = parse(content)

    for (const child of nodes) {
      child.parent = parent as any
    }

    return nodes
  }

  const textNode = new Text(content)
  textNode.parent = parent as any
  return [textNode]
}

/**
 * Replace a text node in-place with the filtered string (or remove it if empty).
 */
function replaceTextNode(textNode: Text, nextContent: string): void {
  const parent = textNode.parent as Element | null

  if (!parent?.children) {
    textNode.data = nextContent
    return
  }

  const index = parent.children.indexOf(textNode)
  if (index === -1) return

  if (nextContent === '') {
    parent.children.splice(index, 1)
  } else if (/<[a-z/!]/i.test(nextContent)) {
    parent.children.splice(index, 1, ...toNodes(nextContent, parent))
  } else {
    textNode.data = nextContent
  }
}

function appendContent(el: Element, value: string): void {
  if (value === '') return

  if (!/<[a-z/!]/i.test(value) && el.children.length > 0) {
    const last = el.children[el.children.length - 1]
    if (last.type === 'text') {
      ;(last as Text).data += value
      return
    }
  }

  el.children.push(...toNodes(value, el))
}

function prependContent(el: Element, value: string): void {
  if (value === '') return

  if (!/<[a-z/!]/i.test(value) && el.children.length > 0) {
    const first = el.children[0]
    if (first.type === 'text') {
      ;(first as Text).data = value + (first as Text).data
      return
    }
  }

  el.children.unshift(...toNodes(value, el))
}

function trimStartNodes(el: Element): void {
  while (el.children.length > 0 && el.children[0].type === 'text') {
    const first = el.children[0] as Text
    const trimmed = protectMarkers(first.data, s => s.trimStart())

    if (trimmed === '') {
      el.children.shift()
    } else {
      first.data = trimmed
      break
    }
  }
}

function trimEndNodes(el: Element): void {
  while (el.children.length > 0 && el.children[el.children.length - 1].type === 'text') {
    const last = el.children[el.children.length - 1] as Text
    const trimmed = protectMarkers(last.data, s => s.trimEnd())

    if (trimmed === '') {
      el.children.pop()
    } else {
      last.data = trimmed
      break
    }
  }
}

function sliceNodes(nodes: ChildNode[], start: number, end: number, state: { offset: number }): ChildNode[] {
  const kept: ChildNode[] = []

  for (const node of nodes) {
    if (node.type === 'text') {
      const text = node as Text
      const len = text.data.length
      const nodeStart = state.offset
      state.offset += len

      const sliceStart = Math.max(0, start - nodeStart)
      const sliceEnd = Math.min(len, end - nodeStart)

      if (sliceStart < sliceEnd) {
        text.data = text.data.slice(sliceStart, sliceEnd)
        kept.push(text)
      }
      continue
    }

    if ('children' in node && node.children) {
      const childEl = node as Element
      if (childEl.children.length === 0) {
        if (state.offset >= start && state.offset < end) {
          kept.push(childEl)
        }
        continue
      }

      const nextChildren = sliceNodes(childEl.children as ChildNode[], start, end, state)
      if (nextChildren.length > 0) {
        childEl.children = nextChildren
        kept.push(childEl)
      }
      continue
    }

    if (state.offset >= start && state.offset < end) {
      kept.push(node)
    }
  }

  return kept
}

function applySlice(el: Element, value: string): void {
  const totalLen = collectTextNodes(el.children as ChildNode[]).reduce((sum, t) => sum + t.data.length, 0)
  const args = value.split(',').map(s => Number.parseInt(s.trim(), 10))
  const rawStart = Number.isNaN(args[0]) ? 0 : args[0]
  const rawEnd = args[1] === undefined || Number.isNaN(args[1]) ? totalLen : args[1]

  const start = rawStart < 0 ? Math.max(totalLen + rawStart, 0) : Math.min(rawStart, totalLen)
  const end = rawEnd < 0 ? Math.max(totalLen + rawEnd, 0) : Math.min(rawEnd, totalLen)

  el.children = sliceNodes(el.children as ChildNode[], start, end, { offset: 0 })
}

function applyTruncate(el: Element, value: string): void {
  const commaIndex = value.indexOf(',')
  const length = Number.parseInt(commaIndex === -1 ? value : value.slice(0, commaIndex), 10)
  const ellipsis = commaIndex === -1 ? '...' : value.slice(commaIndex + 1)

  const totalLen = collectTextNodes(el.children as ChildNode[]).reduce((sum, t) => sum + t.data.length, 0)
  if (totalLen <= length) return

  el.children = sliceNodes(el.children as ChildNode[], 0, Math.max(0, length), { offset: 0 })
  appendContent(el, ellipsis)
}

function applyTruncateWords(el: Element, value: string): void {
  const commaIndex = value.indexOf(',')
  const count = Number.parseInt(commaIndex === -1 ? value : value.slice(0, commaIndex), 10)
  const ellipsis = commaIndex === -1 ? '...' : value.slice(commaIndex + 1)

  const textNodes = collectTextNodes(el.children as ChildNode[])
  const joined = textNodes.map(t => t.data).join('')
  const matches = [...joined.matchAll(/\S+/g)]

  if (matches.length <= count) return

  if (el.children.every(child => child.type === 'text')) {
    const result = protectMarkers(joined, s => defaults['truncate-words'](s, value))
    el.children = toNodes(result, el)
    return
  }

  const cutoff = count <= 0 ? 0 : matches[count - 1].index + matches[count - 1][0].length
  el.children = sliceNodes(el.children as ChildNode[], 0, cutoff, { offset: 0 })
  appendContent(el, ellipsis)
}

function applyDefaultFilter(el: Element, name: string, value: string, filterFn: FilterFunction): void {
  if (name === 'append') {
    appendContent(el, value)
    return
  }
  if (name === 'prepend') {
    prependContent(el, value)
    return
  }
  if (name === 'lstrip') {
    trimStartNodes(el)
    return
  }
  if (name === 'rstrip') {
    trimEndNodes(el)
    return
  }
  if (name === 'trim') {
    trimStartNodes(el)
    trimEndNodes(el)
    return
  }
  if (name === 'capitalize') {
    const firstText = collectTextNodes(el.children as ChildNode[]).find(t => t.data.length > 0)
    if (firstText) {
      const next = protectMarkers(firstText.data, s => filterFn(s, value))
      replaceTextNode(firstText, next)
    }
    return
  }
  if (name === 'remove-first' || name === 'replace-first') {
    for (const textNode of collectTextNodes(el.children as ChildNode[])) {
      const next = protectMarkers(textNode.data, s => filterFn(s, value))
      if (next !== textNode.data) {
        replaceTextNode(textNode, next)
        return
      }
    }
    return
  }
  if (name === 'slice') {
    applySlice(el, value)
    return
  }
  if (name === 'truncate') {
    applyTruncate(el, value)
    return
  }
  if (name === 'truncate-words') {
    applyTruncateWords(el, value)
    return
  }
  if (WHOLE_TEXT_FILTERS.has(name)) {
    const joined = collectTextNodes(el.children as ChildNode[]).map(t => t.data).join('')
    const result = protectMarkers(joined, s => filterFn(s, value))
    el.children = toNodes(result, el)
    return
  }

  applyTextNodeFilter(el, filterFn, value)
}

function applyTextNodeFilter(el: Element, filterFn: FilterFunction, value: string): void {
  const textNodes = collectTextNodes(el.children as ChildNode[])

  if (textNodes.length === 0 && el.children.length === 0) {
    const next = protectMarkers('', s => filterFn(s, value))
    if (next !== '') {
      el.children = toNodes(next, el)
    }
    return
  }

  for (const textNode of textNodes) {
    const next = protectMarkers(textNode.data, s => filterFn(s, value))
    if (next !== textNode.data) {
      replaceTextNode(textNode, next)
    }
  }
}

const MARKUP_TAG = /<!--[\s\S]*?-->|<(?:[^>"']|"[^"]*"|'[^']*')+>/g
const MARKUP_PLACEHOLDER = /\uE002([\uE020-\uE02F]+)\uE003/g

/**
 * Run a custom filter over serialized HTML without letting it alter
 * HTML tags, comments, or attributes. Returns `null` if any markup
 * placeholder is missing, duplicated, or corrupted.
 */
function protectMarkup(html: string, fn: (str: string) => string): string | null {
  if (!html.includes('<')) return fn(html)

  const tags: string[] = []
  const hidden = html.replace(MARKUP_TAG, (tag) => {
    const index = (tags.push(tag) - 1).toString(16)
    return `\uE002${[...index].map(c => String.fromCharCode(0xE020 + Number.parseInt(c, 16))).join('')}\uE003`
  })

  const out = fn(hidden)
  const seen = Array.from<number>({ length: tags.length }).fill(0)
  let invalid = false

  const restored = out.replace(MARKUP_PLACEHOLDER, (match, encoded: string) => {
    const index = Number.parseInt([...encoded].map(c => (c.charCodeAt(0) - 0xE020).toString(16)).join(''), 16)
    if (index < 0 || index >= tags.length || seen[index] > 0) {
      invalid = true
      return match
    }
    seen[index]++
    return tags[index]
  })

  if (invalid || seen.some(count => count !== 1)) return null

  const leftover = out.replace(MARKUP_PLACEHOLDER, '')
  if (/[\uE002\uE003\uE020-\uE02F]/.test(leftover)) return null

  return restored
}

function applyCustomFilter(el: Element, filterFn: FilterFunction, value: string): void {
  if (el.children.every(child => child.type === 'text')) {
    const joined = (el.children as Text[]).map(t => t.data).join('')
    const result = protectMarkers(joined, s => filterFn(s, value))
    el.children = toNodes(result, el)
    return
  }

  const content = serialize(el.children as ChildNode[])
  const result = protectMarkup(content, masked => protectMarkers(masked, s => filterFn(s, value)))

  if (result === null) {
    applyTextNodeFilter(el, filterFn, value)
    return
  }

  el.children = toNodes(result, el)
}

/**
 * Apply transformation functions to the content of elements that have
 * matching filter attributes. Multiple filters on the same element are
 * executed in the order the attributes are defined.
 *
 * Default filters include string manipulation (`uppercase`, `lowercase`,
 * `trim`, etc.), math operations (`plus`, `minus`, `multiply`, etc.),
 * and more.
 *
 * @param html    HTML string to transform.
 * @param custom  Custom filters to merge with the defaults. Pass `false`
 *                to disable all filters (including the defaults).
 * @returns       The transformed HTML string.
 *
 * @example
 * import { filters } from '@maizzle/framework'
 *
 * // Defaults only
 * const out = filters('<p uppercase>foo</p>') // → '<p>FOO</p>'
 *
 * // Add a custom filter
 * filters('<p suffix=" world">hello</p>', {
 *   suffix: (s, v) => s + v,
 * })
 *
 * // Disable all filters
 * filters('<p uppercase>foo</p>', false)
 */
export function filters(html: string, custom: FiltersConfig = {}): string {
  return serialize(filtersDom(parse(html), custom))
}

/**
 * DOM-form of {@link filters} used by the internal transformer pipeline.
 * Takes a parsed DOM, returns a parsed DOM — avoids redundant
 * serialize/parse round-trips when chained with other transformers.
 */
export function filtersDom(dom: ChildNode[], custom: FiltersConfig = {}): ChildNode[] {
  if (custom === false) return dom

  const allFilters = { ...defaults, ...custom }
  const filterNames = new Set(Object.keys(allFilters))

  walkBottomUp(dom, (node) => {
    const el = node as Element

    if (!el.attribs) return

    // Collect matching filter attributes in source order
    const matched: Array<{ name: string; value: string }> = []

    for (const attr of Object.keys(el.attribs)) {
      if (filterNames.has(attr)) {
        matched.push({ name: attr, value: el.attribs[attr] })
      }
    }

    if (matched.length === 0) return

    for (const { name, value } of matched) {
      delete el.attribs[name]

      const filterFn = allFilters[name]
      if (filterFn === defaults[name]) {
        applyDefaultFilter(el, name, value, filterFn)
      } else {
        applyCustomFilter(el, filterFn, value)
      }
    }
  })

  return dom
}
