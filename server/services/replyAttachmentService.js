import supabase from '../supabase.js';
import * as replyAttachmentRepo from '../repositories/replyAttachmentRepository.js';

/*
  Business logic for storing images received on client reply emails.
  Extracts the client's reply-body images from a parsed message, uploads
  them to the private 'reply-images' storage bucket, and records them in
  the reply_attachments table. Never throws in a way that breaks the
  enclosing reply creation flow.
*/

const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB safety cap

const QUOTE_MARKERS = [
  '<div class="gmail_quote"',
  '<blockquote',
  'class="yahoo_quoted',
];

const EXT_BY_MIME = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/svg+xml': 'svg',
  'image/bmp': 'bmp',
  'image/tiff': 'tiff',
  'image/avif': 'avif',
};

/**
 * Extract the cid: identifiers referenced by <img> tags in the client's
 * actual reply body (the HTML above the quoted original / signature block).
 * Returns a lowercase Set of cids for matching against attachment.cid.
 */
export function extractReplyBodyImageCids(parsed) {
  const html = parsed.html || '';
  const lower = html.toLowerCase();

  let cut = html.length;
  for (const marker of QUOTE_MARKERS) {
    const idx = lower.indexOf(marker);
    if (idx !== -1 && idx < cut) cut = idx;
  }
  const visible = html.slice(0, cut);

  const cids = new Set();
  const imgRe = /<img[^>]+src=["']cid:([^"']+)["']/gi;
  let m;
  while ((m = imgRe.exec(visible)) !== null) {
    if (m[1]) cids.add(m[1].trim().toLowerCase());
  }
  return cids;
}

function getExtension(contentType) {
  return EXT_BY_MIME[contentType] || 'img';
}

function normalizeCid(value) {
  return String(value || '').replace(/^<|>$/g, '').trim().toLowerCase();
}

/**
 * Decide whether a mailparser attachment is a reply image we should store:
 * image/*, under the size cap, and either an explicit attachment or an
 * inline cid: image referenced in the client's reply body.
 *
 * @param {object} att - a mailparser parsed.attachments entry
 * @param {Set<string>} bodyCids - cids referenced in the client's reply body
 * @param {number} inlineImageCount - total inline image/* attachments in the message
 */
function shouldStore(att, bodyCids, inlineImageCount) {
  const contentType = att.contentType || '';
  if (!contentType.startsWith('image/')) return false;
  if (att.size && att.size > MAX_IMAGE_BYTES) return false;

  const disposition = att.contentDisposition || '';
  if (disposition !== 'inline') return true; // 'attachment' or absent

  // Inline image: only store if referenced in the reply body...
  const cid = normalizeCid(att.cid || att.contentId);
  if (bodyCids.has(cid)) return true;

  // ...otherwise fall back to keeping the sole inline image when the HTML
  // exposes no cid references at all (some clients omit the matching).
  return bodyCids.size === 0 && inlineImageCount === 1 && cid !== '';
}

/**
 * Store the images included in a client reply email.
 *
 * @param {object} options
 * @param {number} options.companyId - invoice company id (used for storage path)
 * @param {number} options.reminderId - reminder the reply matched
 * @param {number} options.replyId - created replies row id
 * @param {object} options.parsed - mailparser result (parsed.attachments, parsed.html)
 * @returns {Promise<object[]>} the stored reply_attachments rows
 */
export async function saveReplyImages({ companyId, reminderId, replyId, parsed }) {
  const attachments = parsed.attachments || [];
  if (attachments.length === 0) return [];

  const bodyCids = extractReplyBodyImageCids(parsed);
  const inlineImageCount = attachments.filter((a) => {
    const ct = a.contentType || '';
    const disp = a.contentDisposition || '';
    return ct.startsWith('image/') && disp === 'inline';
  }).length;

  const stored = [];

  for (const att of attachments) {
    try {
      if (!shouldStore(att, bodyCids, inlineImageCount)) continue;

      const ext = getExtension(att.contentType);
      const storagePath = `${companyId}/${reminderId}/${Date.now()}_${Math.random().toString(36).slice(2)}.${ext}`;

      const { error: uploadError } = await supabase.storage
        .from('reply-images')
        .upload(storagePath, att.content, {
          contentType: att.contentType,
          upsert: false,
        });

      if (uploadError) {
        console.error(`[ReplyAttachments] Upload failed for ${att.filename || storagePath}:`, uploadError.message || uploadError);
        continue;
      }

      const { data: signedData, error: signedError } = await supabase.storage
        .from('reply-images')
        .createSignedUrl(storagePath, 60 * 60 * 24 * 365 * 10);

      if (signedError) {
        console.error(`[ReplyAttachments] Signed URL failed for ${storagePath}:`, signedError.message || signedError);
        continue;
      }

      const rows = await replyAttachmentRepo.createBatch(replyId, [
        {
          file_name: att.filename || `${Date.now()}.${ext}`,
          mime_type: att.contentType,
          file_url: signedData.signedUrl,
          size: att.size || null,
        },
      ]);

      stored.push(...rows);
    } catch (err) {
      // Never let a bad attachment break the reply row itself
      console.error(`[ReplyAttachments] Failed to store attachment ${att.filename || '(unnamed)'}:`, err.message || err);
    }
  }

  if (stored.length > 0) {
    console.log(`[ReplyAttachments] Stored ${stored.length} image(s) for reply ${replyId}.`);
  }
  return stored;
}
