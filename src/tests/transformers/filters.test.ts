import { describe, it, expect } from 'vitest'
import { filters } from '../../transformers/filters/index.ts'
import type { FiltersConfig } from '../../transformers/filters/index.ts'

function run(html: string, config?: FiltersConfig): string {
  return filters(html, config)
}

describe('filters', () => {
  describe('disabled', () => {
    it('returns HTML unchanged when set to false', () => {
      const html = '<p uppercase>foo</p>'
      expect(run(html, false)).toBe(html)
    })

    it('applies defaults when config is undefined', () => {
      expect(run('<p uppercase>foo</p>')).toBe('<p>FOO</p>')
    })

    it('applies defaults when config is empty object', () => {
      expect(run('<p uppercase>foo</p>', {})).toBe('<p>FOO</p>')
    })
  })

  describe('removes filter attributes', () => {
    it('removes boolean filter attribute', () => {
      const result = run('<p uppercase>foo</p>')
      expect(result).not.toContain('uppercase')
      expect(result).toBe('<p>FOO</p>')
    })

    it('removes filter attribute with value', () => {
      const result = run('<p append=" bar">foo</p>')
      expect(result).not.toContain('append')
      expect(result).toBe('<p>foo bar</p>')
    })

    it('preserves non-filter attributes', () => {
      const result = run('<p class="text" uppercase>foo</p>')
      expect(result).toBe('<p class="text">FOO</p>')
    })
  })

  describe('multiple filters', () => {
    it('applies multiple filters in attribute order', () => {
      const result = run('<p prepend="foo " uppercase>bar</p>')
      expect(result).toBe('<p>FOO BAR</p>')
    })

    it('chains filters correctly', () => {
      const result = run('<p append=" world" uppercase>hello</p>')
      expect(result).toBe('<p>HELLO WORLD</p>')
    })

    it('applies trim then uppercase', () => {
      const result = run('<p trim uppercase>  foo  </p>')
      expect(result).toBe('<p>FOO</p>')
    })
  })

  describe('custom filters', () => {
    it('supports custom filter functions', () => {
      const result = run('<p reverse>hello</p>', {
        reverse: str => str.split('').reverse().join(''),
      })
      expect(result).toBe('<p>olleh</p>')
    })

    it('custom filters override defaults', () => {
      const result = run('<p uppercase>foo</p>', {
        uppercase: () => 'custom',
      })
      expect(result).toBe('<p>custom</p>')
    })

    it('custom filters merge with defaults', () => {
      const result = run('<p uppercase>foo</p><p reverse>bar</p>', {
        reverse: str => str.split('').reverse().join(''),
      })
      expect(result).toBe('<p>FOO</p><p>rab</p>')
    })

    it('custom filter receives attribute value', () => {
      const result = run('<p repeat="3">ab</p>', {
        repeat: (str, value) => str.repeat(Number.parseInt(value, 10)),
      })
      expect(result).toBe('<p>ababab</p>')
    })
  })

  describe('nested elements', () => {
    it('processes child filters before parent filters', () => {
      const result = run('<div uppercase><p append=" world">hello</p></div>')
      expect(result).toBe('<div><p>HELLO WORLD</p></div>')
    })

    it('handles sibling elements with different filters', () => {
      const result = run('<p uppercase>foo</p><p lowercase>BAR</p>')
      expect(result).toBe('<p>FOO</p><p>bar</p>')
    })

    it('preserves nested HTML structure', () => {
      const result = run('<div uppercase>hello <strong>world</strong></div>')
      expect(result).toBe('<div>HELLO <strong>WORLD</strong></div>')
    })

    it('preserves nested links and URL casing', () => {
      const result = run('<p uppercase>Read <a href="https://example.com/Docs?id=aBc">the docs</a></p>')
      expect(result).toBe('<p>READ <a href="https://example.com/Docs?id=aBc">THE DOCS</a></p>')
    })

    it('preserves nested images and attributes', () => {
      const result = run('<p uppercase>Hello <img src="Logo.png" alt="My Logo"> world</p>')
      expect(result).toBe('<p>HELLO <img src="Logo.png" alt="My Logo"> WORLD</p>')
    })

    it('preserves mixed nested markup', () => {
      const result = run('<div uppercase>Hello <strong>world</strong>!</div>')
      expect(result).toBe('<div>HELLO <strong>WORLD</strong>!</div>')
    })

    it('preserves multiple nested elements and attributes', () => {
      const result = run('<div lowercase data-id="KeepMe">HELLO <span class="BoldText">WORLD</span> AND <a href="https://Example.COM/Path">LINK</a></div>')
      expect(result).toBe('<div data-id="KeepMe">hello <span class="BoldText">world</span> and <a href="https://Example.COM/Path">link</a></div>')
    })

    it('preserves empty nested elements', () => {
      const result = run('<p uppercase>Hello <span></span><br> world</p>')
      expect(result).toBe('<p>HELLO <span></span><br> WORLD</p>')
    })

    it('handles sibling elements with nested markup', () => {
      const result = run('<p uppercase><a href="https://a.com/Foo">one</a></p><p lowercase><a href="https://b.com/BAR">TWO</a></p>')
      expect(result).toBe('<p><a href="https://a.com/Foo">ONE</a></p><p><a href="https://b.com/BAR">two</a></p>')
    })

    it('applies custom whole-content filters once on elements with nested markup', () => {
      const result = run('<p suffix="!">Hello <strong>world</strong></p>', {
        suffix: (s, v) => s + v,
      })
      expect(result).toBe('<p>Hello <strong>world</strong>!</p>')
    })

    it('applies custom wrapper filters around nested markup without modifying attributes', () => {
      const result = run('<p wrap>Hello <a href="https://example.com/Docs">world</a></p>', {
        wrap: s => `<span class="badge">${s}</span>`,
      })
      expect(result).toBe('<p><span class="badge">Hello <a href="https://example.com/Docs">world</a></span></p>')
    })

    it('prevents custom text filters from modifying nested tags and attributes', () => {
      const result = run('<p my-upper>Read <a href="https://example.com/Docs?id=aBc">the docs</a></p>', {
        'my-upper': s => s.toUpperCase(),
      })
      expect(result).toBe('<p>READ <a href="https://example.com/Docs?id=aBc">THE DOCS</a></p>')
    })

    it('applies multiple custom filters in order on elements with nested markup', () => {
      const result = run('<p prefix="Hi " suffix="!" my-upper>hello <a href="https://example.com/Docs">world</a></p>', {
        prefix: (s, v) => v + s,
        suffix: (s, v) => s + v,
        'my-upper': s => s.toUpperCase(),
      })
      expect(result).toBe('<p>HI HELLO <a href="https://example.com/Docs">WORLD</a>!</p>')
    })

    it('applies multiple filters on the same element with nested markup', () => {
      const result = run('<p append="!" uppercase>hello <a href="https://example.com/Docs">world</a></p>')
      expect(result).toBe('<p>HELLO <a href="https://example.com/Docs">WORLD</a>!</p>')
    })

    it('applies filters to nested elements before parent elements with attributes intact', () => {
      const result = run('<div uppercase><p append=" world"><a href="https://example.com/Docs">hello</a></p></div>')
      expect(result).toBe('<div><p><a href="https://example.com/Docs">HELLO</a> WORLD</p></div>')
    })

    it('does not modify attribute values with replace filter', () => {
      const result = run('<p replace="foo|bar">foo <a href="https://foo.com/foo">foo</a></p>')
      expect(result).toBe('<p>bar <a href="https://foo.com/foo">bar</a></p>')
    })

    it('applies replace-first only once across nested markup', () => {
      const result = run('<p replace-first="foo|bar">foo <strong>foo</strong></p>')
      expect(result).toBe('<p>bar <strong>foo</strong></p>')
    })

    it('applies remove-first only once across nested markup', () => {
      const result = run('<p remove-first="foo">foo <strong>foo</strong></p>')
      expect(result).toBe('<p> <strong>foo</strong></p>')
    })

    it('applies prepend and append once on elements with nested markup', () => {
      const result = run('<p prepend="Hi " append="!"><strong>world</strong></p>')
      expect(result).toBe('<p>Hi <strong>world</strong>!</p>')
    })

    it('computes size from text content without markup', () => {
      const result = run('<p size>hello <strong>world</strong></p>')
      expect(result).toBe('<p>11</p>')
    })

    it('truncates text while preserving nested markup', () => {
      const result = run('<p truncate="10">hello <strong>world</strong> foo</p>')
      expect(result).toBe('<p>hello <strong>worl</strong>...</p>')
    })

    it('slices text while preserving nested markup', () => {
      const result = run('<p slice="0,8">hello <strong>world</strong></p>')
      expect(result).toBe('<p>hello <strong>wo</strong></p>')
    })

    it('preserves output and raw markers inside nested markup', () => {
      const ptStart = '__MZPT_0123456789abcdef0123456789abcdef_1_S__'
      const ptEnd = '__MZPT_0123456789abcdef0123456789abcdef_1_E__'
      const raw = '__MZRAW_0123456789abcdef0123456789abcdef_0__'
      const html = `<div uppercase>${ptStart}only-pt${ptEnd}<p>shared <a href="https://example.com/Docs">${raw}</a></p></div>`
      expect(run(html)).toBe(`<div>${ptStart}ONLY-PT${ptEnd}<p>SHARED <a href="https://example.com/Docs">${raw}</a></p></div>`)
    })

    it('handles newline-to-br followed by uppercase with nested markup', () => {
      const result = run('<p newline-to-br uppercase>hello\n<a href="https://example.com/Docs">world</a></p>')
      expect(result).toBe('<p>HELLO<br><a href="https://example.com/Docs">WORLD</a></p>')
    })

    it('preserves attributes containing quoted > in custom filters', () => {
      const result = run('<p my-upper><span data-value="first > second">Hello</span></p>', {
        'my-upper': s => s.toUpperCase(),
      })
      expect(result).toBe('<p><span data-value="first > second">HELLO</span></p>')
    })

    it('does not match default replace across nested element boundaries', () => {
      const result = run('<p replace="helloworld|success">hello<strong>world</strong></p>')
      expect(result).toBe('<p>hello<strong>world</strong></p>')
    })

    it('falls back to text nodes when a custom filter reorders placeholders', () => {
      const result = run('<p reverse>hello <!-- keep me --> <a href="https://example.com/Path">world</a></p>', {
        reverse: s => s.split('').reverse().join(''),
      })
      expect(result).toBe('<p> olleh<!-- keep me --> <a href="https://example.com/Path">dlrow</a></p>')
      expect(result).not.toMatch(/[\uE002\uE003\uE020-\uE02F]/)
    })
  })

  describe('elements without filters', () => {
    it('leaves elements without filter attributes unchanged', () => {
      const html = '<p>hello</p>'
      expect(run(html)).toBe(html)
    })

    it('leaves non-matching attributes unchanged', () => {
      const html = '<p class="foo" id="bar">hello</p>'
      expect(run(html)).toBe(html)
    })
  })

  describe('edge cases', () => {
    it('handles empty HTML', () => {
      expect(run('')).toBe('')
    })

    it('handles empty element content', () => {
      expect(run('<p uppercase></p>')).toBe('<p></p>')
    })

    it('handles self-closing elements', () => {
      expect(run('<br><p uppercase>test</p>')).toBe('<br><p>TEST</p>')
    })
  })

  describe('default filters', () => {
    describe('append', () => {
      it('appends text', () => {
        expect(run('<p append=" bar">foo</p>')).toBe('<p>foo bar</p>')
      })
    })

    describe('prepend', () => {
      it('prepends text', () => {
        expect(run('<p prepend="foo ">bar</p>')).toBe('<p>foo bar</p>')
      })
    })

    describe('uppercase', () => {
      it('uppercases the string', () => {
        expect(run('<p uppercase>foo</p>')).toBe('<p>FOO</p>')
      })
    })

    describe('lowercase', () => {
      it('lowercases the string', () => {
        expect(run('<p lowercase>FOO</p>')).toBe('<p>foo</p>')
      })
    })

    describe('capitalize', () => {
      it('capitalizes first letter', () => {
        expect(run('<p capitalize>foo</p>')).toBe('<p>Foo</p>')
      })
    })

    describe('ceil', () => {
      it('rounds up to nearest integer', () => {
        expect(run('<p ceil>1.2</p>')).toBe('<p>2</p>')
      })

      it('handles negative numbers', () => {
        expect(run('<p ceil>-1.8</p>')).toBe('<p>-1</p>')
      })
    })

    describe('floor', () => {
      it('rounds down to nearest integer', () => {
        expect(run('<p floor>1.8</p>')).toBe('<p>1</p>')
      })
    })

    describe('round', () => {
      it('rounds to nearest integer', () => {
        expect(run('<p round>1234.567</p>')).toBe('<p>1235</p>')
      })

      it('rounds down when below .5', () => {
        expect(run('<p round>1.4</p>')).toBe('<p>1</p>')
      })
    })

    describe('escape', () => {
      it('escapes HTML entities', () => {
        // Parser decodes &amp; to &, then escape re-encodes it
        expect(run('<p escape>foo &amp; bar</p>')).toBe('<p>foo &amp; bar</p>')
      })

      it('escapes quotes', () => {
        expect(run('<p escape>say "hello"</p>')).toBe('<p>say &#34;hello&#34;</p>')
      })
    })

    describe('escape-once', () => {
      it('does not double-escape entities', () => {
        expect(run('<p escape-once>foo &amp; bar</p>')).toBe('<p>foo &amp; bar</p>')
      })
    })

    describe('lstrip', () => {
      it('removes leading whitespace', () => {
        expect(run('<p lstrip>  test </p>')).toBe('<p>test </p>')
      })
    })

    describe('rstrip', () => {
      it('removes trailing whitespace', () => {
        expect(run('<p rstrip> test  </p>')).toBe('<p> test</p>')
      })
    })

    describe('trim', () => {
      it('removes leading and trailing whitespace', () => {
        expect(run('<p trim> test </p>')).toBe('<p>test</p>')
      })
    })

    describe('minus', () => {
      it('subtracts numbers', () => {
        expect(run('<p minus="2">3</p>')).toBe('<p>1</p>')
      })
    })

    describe('plus', () => {
      it('adds numbers', () => {
        expect(run('<p plus="2">3</p>')).toBe('<p>5</p>')
      })
    })

    describe('multiply', () => {
      it('multiplies numbers', () => {
        expect(run('<p multiply="2">1.2</p>')).toBe('<p>2.4</p>')
      })
    })

    describe('times', () => {
      it('is an alias for multiply', () => {
        expect(run('<p times="2">1.2</p>')).toBe('<p>2.4</p>')
      })
    })

    describe('divide-by', () => {
      it('divides numbers', () => {
        expect(run('<div divide-by="2">1.2</div>')).toBe('<div>0.6</div>')
      })
    })

    describe('divide', () => {
      it('is an alias for divide-by', () => {
        expect(run('<div divide="2">1.2</div>')).toBe('<div>0.6</div>')
      })
    })

    describe('modulo', () => {
      it('returns remainder', () => {
        expect(run('<p modulo="2">3</p>')).toBe('<p>1</p>')
      })
    })

    describe('newline-to-br', () => {
      it('replaces newlines with br tags', () => {
        expect(run('<p newline-to-br>\ntest\ntest\n</p>')).toBe('<p><br>test<br>test<br></p>')
      })
    })

    describe('strip-newlines', () => {
      it('removes newlines', () => {
        expect(run('<p strip-newlines>\n  test\n  test\n</p>')).toBe('<p>  test  test</p>')
      })
    })

    describe('remove', () => {
      it('removes all occurrences', () => {
        expect(run('<p remove="rain">I strained to see the train through the rain</p>'))
          .toBe('<p>I sted to see the t through the </p>')
      })
    })

    describe('remove-first', () => {
      it('removes first occurrence', () => {
        expect(run('<p remove-first="rain">I strained to see the train through the rain</p>'))
          .toBe('<p>I sted to see the train through the rain</p>')
      })

      it('returns unchanged if not found', () => {
        expect(run('<p remove-first="xyz">hello</p>')).toBe('<p>hello</p>')
      })
    })

    describe('replace', () => {
      it('replaces all occurrences', () => {
        expect(run('<p replace="t|1">test</p>')).toBe('<p>1es1</p>')
      })
    })

    describe('replace-first', () => {
      it('replaces first occurrence', () => {
        expect(run('<p replace-first="t|b">test</p>')).toBe('<p>best</p>')
      })

      it('returns unchanged if not found', () => {
        expect(run('<p replace-first="x|y">hello</p>')).toBe('<p>hello</p>')
      })
    })

    describe('size', () => {
      it('returns string length', () => {
        expect(run('<p size>one</p>')).toBe('<p>3</p>')
      })
    })

    describe('slice', () => {
      it('slices from index', () => {
        expect(run('<p slice="1">test</p>')).toBe('<p>est</p>')
      })

      it('slices with start and end', () => {
        expect(run('<p slice="0,-1">test</p>')).toBe('<p>tes</p>')
      })
    })

    describe('truncate', () => {
      it('truncates with default ellipsis', () => {
        expect(run('<p truncate="17">Ground control to Major Tom.</p>'))
          .toBe('<p>Ground control to...</p>')
      })

      it('truncates with custom ellipsis', () => {
        expect(run('<p truncate="17, no one">Ground control to Major Tom.</p>'))
          .toBe('<p>Ground control to no one</p>')
      })

      it('returns unchanged if shorter than limit', () => {
        expect(run('<p truncate="100">short</p>')).toBe('<p>short</p>')
      })
    })

    describe('truncate-words', () => {
      it('truncates by word count', () => {
        expect(run('<p truncate-words="2">Ground control to Major Tom.</p>'))
          .toBe('<p>Ground control...</p>')
      })

      it('truncates with custom ellipsis', () => {
        expect(run('<p truncate-words="2, over and out">Ground control to Major Tom.</p>'))
          .toBe('<p>Ground control over and out</p>')
      })

      it('returns unchanged if fewer words than limit', () => {
        expect(run('<p truncate-words="10">two words</p>')).toBe('<p>two words</p>')
      })
    })

    describe('url-decode', () => {
      it('decodes URL-encoded string', () => {
        expect(run('<p url-decode>%27Stop%21%27+said+Fred</p>'))
          .toBe("<p>'Stop!' said Fred</p>")
      })
    })

    describe('url-encode', () => {
      it('encodes string for URL', () => {
        expect(run('<p url-encode>user@example.com</p>'))
          .toBe('<p>user%40example.com</p>')
      })
    })
  })
})
