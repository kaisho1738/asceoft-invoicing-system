import supabase from '../supabase.js';
import * as replyAttachmentRepo from '../repositories/replyAttachmentRepository.js';
import { getActiveCompanyId } from '../utils/companyHelper.js';

/*
  Logic for storing images received on client reply emails.
*/

const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB safety cap

const ADMIN_ROLES = new Set(['admin', 'super admin']);

// Clerk reports the org role with an `org:` prefix in the current JWT format
// (e.g. "org:admin"), while legacy sessions use the bare name ("admin").
// Normalize so both match, mirroring webhookService's parseMembershipPayload.
function normalizeOrgRole(orgRole) {
  if (!orgRole) return '';
  return String(orgRole).replace(/^org:/, '').trim();
}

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

function shouldStore(att, bodyCids, inlineImageCount) {
  const contentType = att.contentType || '';
  if (!contentType.startsWith('image/')) return false;
  if (att.size && att.size > MAX_IMAGE_BYTES) return false;

  const disposition = att.contentDisposition || '';
  if (disposition !== 'inline') return true;

  const cid = normalizeCid(att.cid || att.contentId);
  if (bodyCids.has(cid)) return true;

  return bodyCids.size === 0 && inlineImageCount === 1 && cid !== '';
}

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
      console.error(`[ReplyAttachments] Failed to store attachment ${att.filename || '(unnamed)'}:`, err.message || err);
    }
  }

  if (stored.length > 0) {
    console.log(`[ReplyAttachments] Stored ${stored.length} image(s) for reply ${replyId}.`);
  }
  return stored;
}

/*
  Admin-only removal of a reply attachment (image).
  Deletes the file from Supabase Storage and then drops the DB row so
  unnecessary attachments are not kept forever.
*/
export async function deleteReplyAttachment(userId, attachmentId, orgId, orgRole) {
  const isLocalDemo = !process.env.CLERK_PUBLISHABLE_KEY;
  const normalizedRole = isLocalDemo ? 'admin' : normalizeOrgRole(orgRole);
  if (!ADMIN_ROLES.has(normalizedRole)) {
    console.warn(`[ReplyAttachments] Delete denied for role "${orgRole ?? '(none)'}" (normalized "${normalizedRole}")`);
    throw Object.assign(new Error('Only admins can delete reply attachments'), { statusCode: 403 });
  }

  const companyId = await getActiveCompanyId(orgId, userId);

  const attachment = await replyAttachmentRepo.findById(attachmentId);
  const replyCompanyId = attachment?.replies?.company_id ?? null;
  if (!attachment || replyCompanyId !== companyId) {
    throw Object.assign(new Error('Attachment not found'), { statusCode: 404 });
  }

  // Remove the object from storage first. A signed URL looks like
  // /storage/v1/object/sign/reply-images/<storagePath>?token=...
  try {
    const urlObj = new URL(attachment.file_url);
    const pathMatch = urlObj.pathname.match(/\/object\/sign\/reply-images\/(.+)/);
    if (pathMatch) {
      const { error: removeError } = await supabase.storage
        .from('reply-images')
        .remove([pathMatch[1]]);

      if (removeError) {
        console.error(`[ReplyAttachments] Storage remove failed for ${pathMatch[1]}:`, removeError.message || removeError);
      }
    } else {
      console.warn(`[ReplyAttachments] Could not derive storage path from file_url: ${attachment.file_url}`);
    }
  } catch (err) {
    console.error(`[ReplyAttachments] Failed to parse file_url for attachment ${attachmentId}:`, err.message || err);
  }

  // Drop the DB row even if storage cleanup failed so we don't keep stale records.
  await replyAttachmentRepo.remove(attachmentId);
  console.log(`[ReplyAttachments] Deleted attachment ${attachmentId} (${attachment.file_name || '(unnamed)'}).`);
  return { attachment_id: attachment.attachment_id, file_name: attachment.file_name };
}
