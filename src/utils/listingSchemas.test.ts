import { describe, expect, it } from 'vitest'
import { listingFormSchema } from './listingSchemas'

function validInput(overrides: Record<string, unknown> = {}) {
  return {
    title: 'Kurtka zimowa damska',
    description: 'Ciepła kurtka w dobrym stanie, rozmiar M.',
    price: '149,99',
    category: 'fashion',
    condition: 'good',
    subcategory: 'women',
    size: 'M',
    location: 'Warszawa',
    ...overrides,
  }
}

function expectSuccess(input: Record<string, unknown>) {
  const result = listingFormSchema.safeParse(input)
  expect(result.success).toBe(true)
  return result
}

function expectError(input: Record<string, unknown>, path: string) {
  const result = listingFormSchema.safeParse(input)
  expect(result.success).toBe(false)
  if (!result.success) {
    const paths = result.error.issues.map((i) => i.path.join('.'))
    expect(paths).toContain(path)
  }
}

describe('listingFormSchema', () => {
  describe('title', () => {
    it('accepts 3-character title', () => {
      expectSuccess(validInput({ title: 'Abc' }))
    })

    it('accepts 100-character title', () => {
      expectSuccess(validInput({ title: 'a'.repeat(100) }))
    })

    it('rejects 2-character title', () => {
      expectError(validInput({ title: 'Ab' }), 'title')
    })

    it('rejects 101-character title', () => {
      expectError(validInput({ title: 'a'.repeat(101) }), 'title')
    })

    it('rejects empty title', () => {
      expectError(validInput({ title: '' }), 'title')
    })

    it('trims whitespace before validation', () => {
      expectError(validInput({ title: '  Ab  ' }), 'title')
    })
  })

  describe('description', () => {
    it('accepts 10-character description', () => {
      expectSuccess(validInput({ description: 'a'.repeat(10) }))
    })

    it('accepts 5000-character description', () => {
      expectSuccess(validInput({ description: 'a'.repeat(5000) }))
    })

    it('rejects 9-character description', () => {
      expectError(validInput({ description: 'a'.repeat(9) }), 'description')
    })

    it('rejects 5001-character description', () => {
      expectError(validInput({ description: 'a'.repeat(5001) }), 'description')
    })

    it('rejects empty description', () => {
      expectError(validInput({ description: '' }), 'description')
    })
  })

  describe('price', () => {
    it('accepts 0.01', () => {
      const result = listingFormSchema.safeParse(validInput({ price: '0,01' }))
      expect(result.success).toBe(true)
      if (result.success) expect(result.data.price).toBe(0.01)
    })

    it('accepts 999999.99', () => {
      const result = listingFormSchema.safeParse(validInput({ price: '999999,99' }))
      expect(result.success).toBe(true)
      if (result.success) expect(result.data.price).toBe(999999.99)
    })

    it('accepts price with dot separator', () => {
      const result = listingFormSchema.safeParse(validInput({ price: '12.55' }))
      expect(result.success).toBe(true)
      if (result.success) expect(result.data.price).toBe(12.55)
    })

    it('accepts price with comma separator', () => {
      const result = listingFormSchema.safeParse(validInput({ price: '12,55' }))
      expect(result.success).toBe(true)
      if (result.success) expect(result.data.price).toBe(12.55)
    })

    it('accepts price with one decimal place (12,5)', () => {
      const result = listingFormSchema.safeParse(validInput({ price: '12,5' }))
      expect(result.success).toBe(true)
      if (result.success) expect(result.data.price).toBe(12.5)
    })

    it('accepts integer price', () => {
      const result = listingFormSchema.safeParse(validInput({ price: '50' }))
      expect(result.success).toBe(true)
      if (result.success) expect(result.data.price).toBe(50)
    })

    it('rejects 0.00', () => {
      expectError(validInput({ price: '0,00' }), 'price')
    })

    it('rejects 0', () => {
      expectError(validInput({ price: '0' }), 'price')
    })

    it('rejects 1000000 (above max)', () => {
      expectError(validInput({ price: '1000000' }), 'price')
    })

    it('rejects 12.555 (3 decimal places)', () => {
      expectError(validInput({ price: '12.555' }), 'price')
    })

    it('rejects 12,555 (3 decimal places with comma)', () => {
      expectError(validInput({ price: '12,555' }), 'price')
    })

    it('rejects empty price', () => {
      expectError(validInput({ price: '' }), 'price')
    })

    it('rejects non-numeric price', () => {
      expectError(validInput({ price: 'abc' }), 'price')
    })

    it('accepts 19.99', () => {
      const result = listingFormSchema.safeParse(validInput({ price: '19.99' }))
      expect(result.success).toBe(true)
      if (result.success) expect(result.data.price).toBe(19.99)
    })
  })

  describe('category', () => {
    it('accepts all valid categories', () => {
      for (const cat of ['fashion', 'electronics', 'home', 'sports', 'other']) {
        const input = cat === 'fashion'
          ? validInput({ category: cat })
          : validInput({ category: cat, subcategory: '', size: '' })
        expectSuccess(input)
      }
    })

    it('rejects invalid category', () => {
      expectError(validInput({ category: 'invalid' }), 'category')
    })

    it('rejects empty category', () => {
      expectError(validInput({ category: '' }), 'category')
    })
  })

  describe('condition', () => {
    it('accepts all valid conditions', () => {
      for (const cond of ['new', 'like-new', 'good', 'fair']) {
        expectSuccess(validInput({ condition: cond }))
      }
    })

    it('rejects invalid condition', () => {
      expectError(validInput({ condition: 'broken' }), 'condition')
    })
  })

  describe('fashion category — subcategory and size', () => {
    it('requires subcategory for fashion', () => {
      expectError(validInput({ category: 'fashion', subcategory: '' }), 'subcategory')
    })

    it('requires subcategory for fashion (undefined)', () => {
      expectError(validInput({ category: 'fashion', subcategory: undefined }), 'subcategory')
    })

    it('accepts fashion with valid subcategory and size', () => {
      expectSuccess(validInput({ category: 'fashion', subcategory: 'women', size: 'M' }))
    })

    it('accepts fashion with subcategory and no size (optional)', () => {
      expectSuccess(validInput({ category: 'fashion', subcategory: 'men', size: '' }))
    })

    it('rejects invalid subcategory for fashion', () => {
      expectError(
        validInput({ category: 'fashion', subcategory: 'invalid' }),
        'subcategory',
      )
    })

    it('rejects size not in subcategory list', () => {
      expectError(
        validInput({ category: 'fashion', subcategory: 'women', size: '999XYZ' }),
        'size',
      )
    })

    it('accepts kids size "98" (height)', () => {
      expectSuccess(validInput({ category: 'fashion', subcategory: 'kids', size: '98' }))
    })

    it('accepts kids shoe size "27"', () => {
      expectSuccess(validInput({ category: 'fashion', subcategory: 'kids', size: '27' }))
    })

    it('accepts men shoe size "43"', () => {
      expectSuccess(validInput({ category: 'fashion', subcategory: 'men', size: '43' }))
    })

    it('rejects women size "3XL" (not in women list)', () => {
      expectError(
        validInput({ category: 'fashion', subcategory: 'women', size: '3XL' }),
        'size',
      )
    })
  })

  describe('non-fashion category — no subcategory or size', () => {
    it('rejects subcategory for electronics', () => {
      expectError(
        validInput({ category: 'electronics', subcategory: 'women', size: '' }),
        'subcategory',
      )
    })

    it('rejects size for sports', () => {
      expectError(
        validInput({ category: 'sports', subcategory: '', size: 'M' }),
        'size',
      )
    })

    it('accepts electronics without subcategory and size', () => {
      expectSuccess(validInput({ category: 'electronics', subcategory: '', size: '' }))
    })
  })

  describe('location', () => {
    it('accepts valid location', () => {
      expectSuccess(validInput({ location: 'Kraków' }))
    })

    it('accepts empty location', () => {
      expectSuccess(validInput({ location: '' }))
    })

    it('accepts missing location', () => {
      const input = validInput()
      delete (input as Record<string, unknown>).location
      expectSuccess(input)
    })

    it('rejects location over 60 characters', () => {
      expectError(validInput({ location: 'a'.repeat(61) }), 'location')
    })
  })

  describe('output transformation', () => {
    it('transforms comma price to number', () => {
      const result = listingFormSchema.safeParse(validInput({ price: '49,99' }))
      expect(result.success).toBe(true)
      if (result.success) {
        expect(result.data.price).toBe(49.99)
        expect(typeof result.data.price).toBe('number')
      }
    })

    it('trims title and description', () => {
      const result = listingFormSchema.safeParse(
        validInput({ title: '  Kurtka  ', description: '  Opis długi wystarczająco  ' }),
      )
      expect(result.success).toBe(true)
      if (result.success) {
        expect(result.data.title).toBe('Kurtka')
        expect(result.data.description).toBe('Opis długi wystarczająco')
      }
    })

    it('normalizes empty location to undefined', () => {
      const result = listingFormSchema.safeParse(validInput({ location: '' }))
      expect(result.success).toBe(true)
      if (result.success) {
        expect(result.data.location).toBeUndefined()
      }
    })

    it('normalizes whitespace-only location to undefined', () => {
      const result = listingFormSchema.safeParse(validInput({ location: '   ' }))
      expect(result.success).toBe(true)
      if (result.success) {
        expect(result.data.location).toBeUndefined()
      }
    })

    it('normalizes empty subcategory to undefined for non-fashion', () => {
      const result = listingFormSchema.safeParse(
        validInput({ category: 'electronics', subcategory: '', size: '' }),
      )
      expect(result.success).toBe(true)
      if (result.success) {
        expect(result.data.subcategory).toBeUndefined()
        expect(result.data.size).toBeUndefined()
      }
    })

    it('preserves valid location value', () => {
      const result = listingFormSchema.safeParse(validInput({ location: '  Kraków  ' }))
      expect(result.success).toBe(true)
      if (result.success) {
        expect(result.data.location).toBe('Kraków')
      }
    })
  })

  describe('price error messages', () => {
    it('gives only format error for non-numeric input (no decimal error)', () => {
      const result = listingFormSchema.safeParse(validInput({ price: 'abc' }))
      expect(result.success).toBe(false)
      if (!result.success) {
        const priceIssues = result.error.issues.filter((i) => i.path[0] === 'price')
        expect(priceIssues).toHaveLength(1)
        expect(priceIssues[0].message).toContain('poprawną cenę')
      }
    })

    it('gives only format error for input with letters (12abc)', () => {
      const result = listingFormSchema.safeParse(validInput({ price: '12abc' }))
      expect(result.success).toBe(false)
      if (!result.success) {
        const priceIssues = result.error.issues.filter((i) => i.path[0] === 'price')
        expect(priceIssues).toHaveLength(1)
        expect(priceIssues[0].message).toContain('poprawną cenę')
      }
    })

    it('gives decimal error for 3 decimal places', () => {
      const result = listingFormSchema.safeParse(validInput({ price: '12.555' }))
      expect(result.success).toBe(false)
      if (!result.success) {
        const priceIssues = result.error.issues.filter((i) => i.path[0] === 'price')
        expect(priceIssues).toHaveLength(1)
        expect(priceIssues[0].message).toContain('2 miejsca')
      }
    })

    it('gives min error for price below 0.01', () => {
      const result = listingFormSchema.safeParse(validInput({ price: '0,00' }))
      expect(result.success).toBe(false)
      if (!result.success) {
        const priceIssue = result.error.issues.find((i) => i.path[0] === 'price')
        expect(priceIssue?.message).toContain('0,01')
      }
    })

    it('gives max error for price above 999999.99', () => {
      const result = listingFormSchema.safeParse(validInput({ price: '1000000' }))
      expect(result.success).toBe(false)
      if (!result.success) {
        const priceIssue = result.error.issues.find((i) => i.path[0] === 'price')
        expect(priceIssue?.message).toContain('999')
      }
    })
  })
})
