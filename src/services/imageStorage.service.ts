/**
 * Card Image Storage Service — Supabase Storage ('card-images' bucket)
 *
 * - Keeps high visual quality (WebP 0.85 up to 1024px, or keeps original file when
 *   already lightweight / animated GIF).
 * - Deduplicates images via SHA-256 hash so identical images across decks/students
 *   are stored ONCE in Storage and referenced by a short CDN URL (~90 bytes) in Postgres.
 * - Falls back safely to Base64 Data URL when offline or in local mode.
 */

import { isLocalMode, supabase } from './storage'
import { compressBase64 } from '../lib/utils'

const BUCKET_NAME = 'card-images'
const MAX_WIDTH = 1024
const WEBP_QUALITY = 0.85
const JPEG_QUALITY = 0.88

// In-memory session cache: sha256 -> public CDN URL
const uploadedUrlCache = new Map<string, string>()

function getExtForMime(mime: string): string {
  const clean = mime.toLowerCase().split(';')[0].trim()
  if (clean === 'image/webp') return 'webp'
  if (clean === 'image/png') return 'png'
  if (clean === 'image/gif') return 'gif'
  return 'jpg'
}

function dataUrlToBlob(dataUrl: string): Blob {
  const [header, base64Data] = dataUrl.split(',')
  const mimeMatch = header.match(/data:([^;]+);/)
  const mime = mimeMatch ? mimeMatch[1] : 'image/jpeg'
  const binaryStr = atob(base64Data)
  const len = binaryStr.length
  const bytes = new Uint8Array(len)
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryStr.charCodeAt(i)
  }
  return new Blob([bytes], { type: mime })
}

async function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = reject
    reader.readAsDataURL(blob)
  })
}

async function computeSha256Hex(buffer: ArrayBuffer): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const hashBuffer = await crypto.subtle.digest('SHA-256', buffer)
    const hashArray = Array.from(new Uint8Array(hashBuffer))
    return hashArray.map(b => b.toString(16).padStart(2, '0')).join('')
  }
  // Simple fallback hash for non-secure contexts
  const bytes = new Uint8Array(buffer)
  let h1 = 0xdeadbeef
  let h2 = 0x41c6ce57
  for (let i = 0; i < bytes.length; i++) {
    h1 = Math.imul(h1 ^ bytes[i], 2654435761)
    h2 = Math.imul(h2 ^ bytes[i], 1597334677)
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}_${bytes.length}`
}

async function canvasToBlob(canvas: HTMLCanvasElement, mime: string, quality: number): Promise<Blob | null> {
  return new Promise(resolve => {
    canvas.toBlob(blob => resolve(blob), mime, quality)
  })
}

/**
 * Optimizes an image Blob/File to high-quality WebP (up to 1024px wide).
 * Preserves GIFs and preserves original files if already small & web-ready without upscaling.
 */
async function optimizeImageBlob(inputBlob: Blob): Promise<Blob> {
  const originalMime = (inputBlob.type || 'image/jpeg').toLowerCase()

  // Preserva GIFs animados sem re-encodar
  if (originalMime === 'image/gif') {
    return inputBlob
  }

  // Em ambientes sem DOM/canvas, devolve o blob original
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return inputBlob
  }

  const objectUrl = URL.createObjectURL(inputBlob)
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image()
      el.onload = () => resolve(el)
      el.onerror = reject
      el.src = objectUrl
    })

    let width = img.naturalWidth || img.width
    let height = img.naturalHeight || img.height
    const needsResize = width > MAX_WIDTH

    if (needsResize) {
      height = Math.round((height * MAX_WIDTH) / width)
      width = MAX_WIDTH
    }

    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, width)
    canvas.height = Math.max(1, height)
    const ctx = canvas.getContext('2d')
    if (!ctx) return inputBlob

    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)

    // Prefere WebP alta qualidade (0.85); se o navegador não suportar WebP no canvas, usa JPEG 0.88
    let encoded = await canvasToBlob(canvas, 'image/webp', WEBP_QUALITY)
    if (!encoded || encoded.type !== 'image/webp') {
      encoded = await canvasToBlob(canvas, 'image/jpeg', JPEG_QUALITY)
    }

    if (!encoded) return inputBlob

    // Se a imagem original já não precisava redimensionar e é menor que a re-codificada, mantém original intacta
    const isAllowedOriginal = ['image/webp', 'image/jpeg', 'image/png'].includes(originalMime)
    if (!needsResize && isAllowedOriginal && inputBlob.size <= encoded.size) {
      return inputBlob
    }

    return encoded
  } catch {
    return inputBlob
  } finally {
    URL.revokeObjectURL(objectUrl)
  }
}

/**
 * Uploads an already-optimized image Blob to Supabase Storage with SHA-256 deduplication.
 * Returns the public CDN URL, or falls back to Base64 Data URL if offline/unavailable.
 */
async function uploadBlobToCardStorage(blob: Blob): Promise<string> {
  if (isLocalMode || !supabase) {
    return blobToDataUrl(blob)
  }

  try {
    const buffer = await blob.arrayBuffer()
    const hash = await computeSha256Hex(buffer)

    const cached = uploadedUrlCache.get(hash)
    if (cached) return cached

    const ext = getExtForMime(blob.type || 'image/webp')
    const filePath = `cards/${hash}.${ext}`

    const { error } = await supabase.storage
      .from(BUCKET_NAME)
      .upload(filePath, blob, {
        contentType: blob.type || 'image/webp',
        cacheControl: '31536000',
        upsert: true,
      })

    if (error) {
      console.warn('[ImageStorage] Falha no upload para Storage, usando fallback local:', error.message)
      return blobToDataUrl(blob)
    }

    const { data } = supabase.storage.from(BUCKET_NAME).getPublicUrl(filePath)
    if (data?.publicUrl) {
      uploadedUrlCache.set(hash, data.publicUrl)
      return data.publicUrl
    }

    return blobToDataUrl(blob)
  } catch (err) {
    console.warn('[ImageStorage] Erro inesperado no upload, usando fallback local:', err)
    return blobToDataUrl(blob)
  }
}

export const imageStorageService = {
  /**
   * Optimizes and uploads a File (upload input or clipboard paste) to Supabase Storage.
   * Returns a short CDN URL (or Base64 fallback offline).
   */
  async uploadCardImageFile(file: File): Promise<string> {
    const optimized = await optimizeImageBlob(file)
    return uploadBlobToCardStorage(optimized)
  },

  /**
   * If value is a `data:image/...` Base64 string, optimizes & uploads it to Supabase Storage
   * and returns the public CDN URL. If it is already an http(s) URL or empty, returns it unchanged.
   */
  async ensureImageUrl(imageValue?: string | null): Promise<string | undefined> {
    if (!imageValue) return undefined
    const trimmed = imageValue.trim()
    if (!trimmed) return undefined
    if (!trimmed.startsWith('data:image')) return trimmed

    if (isLocalMode || !supabase) {
      return compressBase64(trimmed, MAX_WIDTH, JPEG_QUALITY).catch(() => trimmed)
    }

    try {
      const rawBlob = dataUrlToBlob(trimmed)
      const optimized = await optimizeImageBlob(rawBlob)
      return await uploadBlobToCardStorage(optimized)
    } catch {
      return trimmed
    }
  },

  /**
   * Uploads all `data:image` Base64 fields in an array of cards in small parallel batches
   * (with automatic SHA-256 deduplication across the batch).
   */
  async uploadCardImagesBatch<T extends { front_image?: string | null; back_image?: string | null }>(
    cards: T[],
    concurrency = 6
  ): Promise<T[]> {
    if (isLocalMode || !supabase || !cards || cards.length === 0) return cards

    const hasAnyBase64 = cards.some(
      c =>
        (typeof c.front_image === 'string' && c.front_image.startsWith('data:image')) ||
        (typeof c.back_image === 'string' && c.back_image.startsWith('data:image'))
    )
    if (!hasAnyBase64) return cards

    const result: T[] = cards.map(c => ({ ...c }))
    const uniqueDataUrls = new Set<string>()
    result.forEach(c => {
      if (typeof c.front_image === 'string' && c.front_image.startsWith('data:image')) {
        uniqueDataUrls.add(c.front_image)
      }
      if (typeof c.back_image === 'string' && c.back_image.startsWith('data:image')) {
        uniqueDataUrls.add(c.back_image)
      }
    })

    const urlList = Array.from(uniqueDataUrls)
    const resolvedMap = new Map<string, string>()

    for (let i = 0; i < urlList.length; i += concurrency) {
      const chunk = urlList.slice(i, i + concurrency)
      await Promise.all(
        chunk.map(async dataUrl => {
          const uploaded = await this.ensureImageUrl(dataUrl)
          if (uploaded) resolvedMap.set(dataUrl, uploaded)
        })
      )
    }

    return result.map(c => ({
      ...c,
      front_image:
        typeof c.front_image === 'string' && resolvedMap.has(c.front_image)
          ? resolvedMap.get(c.front_image)
          : c.front_image,
      back_image:
        typeof c.back_image === 'string' && resolvedMap.has(c.back_image)
          ? resolvedMap.get(c.back_image)
          : c.back_image,
    }))
  },
}
